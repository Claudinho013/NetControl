import unittest
from ipaddress import ip_address
from types import SimpleNamespace
from app.services.ipam import network, describe, usable, occupancy

class IpamMathTests(unittest.TestCase):
    def test_capacity(self):
        for cidr, capacity in [('192.0.2.0/24','254'),('192.0.2.0/31','2'),('192.0.2.1/32','1'),('2001:db8::/64',str(2**64)),('::/0',str(2**128))]:
            self.assertEqual(describe(network(cidr))['capacity'],capacity)
    def test_invalid(self):
        with self.assertRaises(ValueError): network('192.0.2.1/24')
        self.assertFalse(usable(network('192.0.2.0/24'),ip_address('192.0.2.255')))
        self.assertFalse(usable(network('192.0.2.0/24'),ip_address('::1')))
    def test_conflicts(self):
        devices=[SimpleNamespace(id=i,name=str(i),ip_address='192.0.2.1') for i in range(2)]
        groups=occupancy(network('192.0.2.0/24'),devices,[SimpleNamespace(id=1,address='192.0.2.1',label='lab')])
        self.assertEqual(len(groups),1)
        self.assertEqual(len(groups['192.0.2.1']['devices']),2)
