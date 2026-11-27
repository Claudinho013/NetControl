import re
import subprocess
from collections import deque
from contextlib import contextmanager
from decimal import Decimal
from ipaddress import IPv4Address, IPv6Address, ip_address
from threading import Lock
from time import monotonic

from fastapi import HTTPException

from app.core.config import settings
from app.models.device import DeviceStatus
from app.schemas.device_check import IcmpResult


def allowed_host(value: object) -> IPv4Address | IPv6Address:
    try:
        host = ip_address(str(value))
    except ValueError:
        raise HTTPException(403, "ICMP destination not allowed") from None
    networks = [net for net in settings.ICMP_ALLOWED_NETWORKS if host in net]
    denied = host.is_unspecified or host.is_multicast or not networks
    if isinstance(host, IPv4Address):
        denied |= int(host) == 0xffffffff or any(
            net.prefixlen < 31 and host in (net.broadcast_address, net.network_address)
            for net in networks
        )
    else:
        denied |= host.ipv4_mapped is not None or host.scope_id is not None
    if denied:
        raise HTTPException(403, "ICMP destination not allowed")
    return host


class CheckLimiter:
    """Bound in-flight probes and starts per rolling minute, per API process."""

    def __init__(self):
        self.lock = Lock()
        self.active = set()
        self.starts = deque()

    @contextmanager
    def reserve(self, host):
        with self.lock:
            now = monotonic()
            while self.starts and now - self.starts[0][0] >= 60:
                self.starts.popleft()
            if (len(self.active) >= 2 or host in self.active or len(self.starts) >= 12
                    or any(h == host and now - t < 10 for t, h in self.starts)):
                raise HTTPException(429, "ICMP check limit reached")
            self.starts.append((now, host))
            self.active.add(host)
        try:
            yield
        finally:
            with self.lock:
                self.active.remove(host)


limiter = CheckLimiter()


def unknown(message: str) -> IcmpResult:
    return IcmpResult(status=DeviceStatus.UNKNOWN, error_message=message)


def parse_summary(output: str) -> IcmpResult:
    counts = re.search(r"^(\d+) packets transmitted, (\d+) received,.*?(\d+(?:\.\d+)?)% packet loss",
                       output, re.MULTILINE)
    if not counts:
        return unknown("ICMP summary unavailable")
    sent, received = map(int, counts.groups()[:2])
    if not 0 <= received <= sent <= 4 or not sent:
        return unknown("Invalid ICMP packet counts")
    result = IcmpResult(status=DeviceStatus.ONLINE if received else DeviceStatus.OFFLINE,
                        packets_sent=sent, packets_received=received,
                        packet_loss=Decimal(100 * (sent - received)) / sent)
    number = r"(\d+(?:\.\d+)?)"
    rtt = re.search(r"^rtt min/avg/max/mdev = " + "/".join([number] * 4) + r" ms$",
                    output, re.MULTILINE)
    if rtt and received:
        (result.latency_min_ms, result.latency_avg_ms,
         result.latency_max_ms, result.latency_mdev_ms) = map(Decimal, rtt.groups())
    return result


def ping(host: IPv4Address | IPv6Address) -> IcmpResult:
    host = allowed_host(host)
    try:
        run = subprocess.run(
            ["/usr/bin/ping", f"-{host.version}", "-n", "-c", "4", "-W", "1", "-w", "7", str(host)],
            shell=False, capture_output=True, text=True, errors="replace",
            env={"LC_ALL": "C"}, timeout=8,
        )
    except subprocess.TimeoutExpired:
        return unknown("ICMP deadline exceeded")
    except PermissionError:
        return unknown("ICMP permission denied")
    except OSError:
        return unknown("ICMP execution unavailable")
    if run.returncode not in (0, 1):
        return unknown("ICMP execution failed")
    result = parse_summary(run.stdout)
    if run.stderr.strip() and result.status != DeviceStatus.ONLINE:
        return unknown("ICMP execution failed")
    return result
