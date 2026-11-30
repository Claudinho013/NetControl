import unittest
from app.core.auth import digest, hasher, verify, csrf
from fastapi import HTTPException
from types import SimpleNamespace

class AuthUnitTests(unittest.TestCase):
    def test_password(self):
        encoded = hasher.hash('a long test password')
        self.assertTrue(verify(encoded, 'a long test password'))
        self.assertFalse(verify(encoded, 'incorrect'))
    def test_digest(self):
        self.assertEqual(len(digest('test')), 64)
        self.assertNotEqual(digest('test'), 'test')
    def test_csrf(self):
        with self.assertRaises(HTTPException):
            csrf(SimpleNamespace(headers={}))
        csrf(SimpleNamespace(headers={'x-netcontrol-request': '1'}))
