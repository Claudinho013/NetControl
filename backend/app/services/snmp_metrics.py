def rate(previous, current, seconds, old_uptime, uptime, old_discontinuity, discontinuity):
    if any(v is None for v in (previous, current, old_uptime, uptime, old_discontinuity, discontinuity)) or seconds <= 0 or uptime < old_uptime or discontinuity != old_discontinuity or current < previous:
        return None
    return round((current - previous) * 8 / seconds, 3)

def memory_percent(rows):
    total = sum(size * units for size, used, units in rows if size > 0 and units > 0 and 0 <= used <= size)
    used = sum(used * units for size, used, units in rows if size > 0 and units > 0 and 0 <= used <= size)
    return round(100 * used / total, 2) if total else None
