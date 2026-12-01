import unittest
from unittest.mock import patch
from ipaddress import IPv4Network
from app.services.discovery import targets


class DiscoveryTests(unittest.TestCase):
    def test_loopback(self):
        with patch("app.services.discovery.settings.ICMP_ALLOWED_NETWORKS", [IPv4Network("127.0.0.1/32")]):
            self.assertEqual([str(x) for x in targets("127.0.0.1/32")], ["127.0.0.1"])
            for value in ("192.168.1.0/24", "8.8.8.8/32", "::1/128", "127.0.0.1/26", "127.0.0.1", "garbage", "127.0.0.1/33"):
                with self.assertRaises(ValueError):
                    targets(value)

    def test_metadata_unavailable(self):
        from app.services.discovery import metadata
        from ipaddress import ip_address
        with patch('app.services.discovery.subprocess.run', side_effect=OSError):
            self.assertEqual(metadata(ip_address('127.0.0.1')), {'mac': None, 'hostname': None})

    def test_metadata_parsing(self):
        from app.services.discovery import metadata
        from ipaddress import ip_address
        from types import SimpleNamespace
        with patch('app.services.discovery.subprocess.run', side_effect=[SimpleNamespace(stdout='127.0.0.1 dev eth0 lladdr aa:bb:cc:dd:ee:ff REACHABLE'), SimpleNamespace(stdout='127.0.0.1 lab-host')]):
            self.assertEqual(metadata(ip_address('127.0.0.1')), {'mac': 'aa:bb:cc:dd:ee:ff', 'hostname': 'lab-host'})

    def test_address_limit_inside_authorized_network(self):
        with patch("app.services.discovery.settings.ICMP_ALLOWED_NETWORKS", [IPv4Network("127.0.0.0/8")]):
            self.assertEqual(len(targets("127.0.1.0/26")), 62)
            with self.assertRaises(ValueError):
                targets("127.0.1.0/25")
