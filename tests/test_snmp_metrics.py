import unittest
from app.services.snmp_metrics import rate, memory_percent

class SnmpMetricsTests(unittest.TestCase):
    def test_rate(self):
        self.assertEqual(rate(100, 200, 2, 100, 200, 0, 0), 400)
    def test_reset(self):
        self.assertIsNone(rate(200, 100, 2, 100, 200, 0, 0))
        self.assertIsNone(rate(100, 200, 2, 200, 100, 0, 0))
        self.assertIsNone(rate(100, 200, 2, 100, 200, 0, 1))
    def test_missing(self):
        self.assertIsNone(rate(None, 200, 2, 100, 200, 0, 0))
        self.assertIsNone(rate(100, 200, 0, 100, 200, 0, 0))
    def test_memory(self):
        self.assertEqual(memory_percent([(100,50,1024)]), 50)
        self.assertIsNone(memory_percent([(0,0,1)]))
