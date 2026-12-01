import os
import signal
import threading
import logging
from sqlalchemy import select
from app.db.session import SessionLocal
from app.models.snmp import SnmpProfile
from app.services.snmp import poll

def main():
    if os.environ.get('NETCONTROL_SNMP_ENABLED') != 'true':
        return
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    while not stop.is_set():
        try:
            with SessionLocal() as db:
                ids = list(db.scalars(select(SnmpProfile.device_id).where(SnmpProfile.enabled.is_(True)).order_by(SnmpProfile.device_id)))
            for device_id in ids:
                if stop.is_set():
                    break
                poll(device_id)
        except Exception:
            logging.warning('SNMP worker iteration failed')
        stop.wait(5)

if __name__ == '__main__':
    main()
