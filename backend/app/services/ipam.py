from ipaddress import ip_network, ip_address

def network(value):
    if "/" not in value or not value.rsplit("/", 1)[1].isdigit():
        raise ValueError("CIDR prefix required")
    return ip_network(value, strict=True)

def bounds(net):
    first, last = int(net.network_address), int(net.broadcast_address)
    if net.version == 4 and net.prefixlen < 31:
        first += 1
        last -= 1
    return first, last

def usable(net, address):
    first, last = bounds(net)
    return address.version == net.version and first <= int(address) <= last

def describe(net):
    first, last = bounds(net)
    cls = type(net.network_address)
    return dict(cidr=str(net), version=net.version, capacity=str(last-first+1), first=str(cls(first)), last=str(cls(last)))

def occupancy(net, devices, reservations):
    groups = {}
    for device in devices:
        addr = ip_address(str(device.ip_address).split('/')[0])
        if usable(net, addr):
            groups.setdefault(str(addr), {'devices': [], 'reservation': None})['devices'].append({'id': str(device.id), 'name': device.name})
    for row in reservations:
        groups.setdefault(row.address, {'devices': [], 'reservation': None})['reservation'] = {'id': str(row.id), 'label': row.label}
    return groups
