import socket
import subprocess
import unittest
from contextlib import ExitStack
from decimal import Decimal
from ipaddress import ip_address, ip_network
from unittest.mock import patch

from fastapi import HTTPException

from app.services import icmp_service as icmp


class PingTests(unittest.TestCase):
    def setUp(self):
        config = patch.object(icmp.settings, "ICMP_ALLOWED_NETWORKS",
                              [ip_network("127.0.0.1/32"), ip_network("::1/128")])
        config.start()
        self.addCleanup(config.stop)

    def test_ipv4(self):
        result = icmp.ping(ip_address("127.0.0.1"))
        self.assertEqual((result.status, result.packets_sent, result.packets_received), ("online", 4, 4))
        self.assertIsNotNone(result.latency_mdev_ms)

    def test_ipv6(self):
        try:
            with socket.socket(socket.AF_INET6) as sock:
                sock.bind(("::1", 0))
        except OSError:
            self.skipTest("IPv6 loopback unavailable")
        self.assertEqual(icmp.ping(ip_address("::1")).packets_received, 4)

    def test_partial_and_no_reply(self):
        partial = icmp.parse_summary("4 packets transmitted, 2 received, 50% packet loss, time 3ms\n"
                                     "rtt min/avg/max/mdev = 1.000/2.000/3.000/1.000 ms\n")
        self.assertEqual((partial.status, partial.packet_loss, partial.latency_mdev_ms),
                         ("online", Decimal(50), Decimal(1)))
        offline = icmp.parse_summary("4 packets transmitted, 0 received, +4 errors, 100% packet loss")
        self.assertEqual((offline.status, offline.packet_loss, offline.latency_avg_ms), ("offline", 100, None))
        self.assertEqual(icmp.parse_summary("incomplete summary").status, "unknown")

    def test_execution_errors(self):
        for error in [PermissionError(), FileNotFoundError(), subprocess.TimeoutExpired("ping", 8)]:
            with self.subTest(error=type(error)), patch.object(subprocess, "run", side_effect=error):
                result = icmp.ping(ip_address("127.0.0.1"))
                self.assertEqual(result.status, "unknown")
                self.assertIsNone(result.packets_sent)
                self.assertTrue(result.error_message)

    def test_denied_destinations(self):
        nets = [ip_network("192.0.2.0/24"), ip_network("::/0"), ip_network("0.0.0.0/0")]
        with patch.object(icmp.settings, "ICMP_ALLOWED_NETWORKS", nets):
            for host in ("0.0.0.0", "::", "224.0.0.1", "ff02::1", "255.255.255.255", "192.0.2.255",
                         "::ffff:192.0.2.1", "localhost", "-c", "192.0.2.1/24"):
                with self.subTest(host=host), self.assertRaises(HTTPException):
                    icmp.allowed_host(host)

    def test_global_limits(self):
        limiter = icmp.CheckLimiter()
        with ExitStack() as stack:
            for host in ("first", "second"):
                stack.enter_context(limiter.reserve(host))
            with self.assertRaises(HTTPException):
                stack.enter_context(limiter.reserve("third"))
        for i in range(10):
            with limiter.reserve(str(i)):
                pass
        with self.assertRaises(HTTPException):
            with limiter.reserve("new"):
                pass
