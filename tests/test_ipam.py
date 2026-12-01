from test_device_crud import DatabaseApiCase

BASE='/api/v1/ipam'
class IpamTests(DatabaseApiCase):
    def test_crud_and_inventory(self):
        body=dict(cidr='192.0.2.0/24',name='Lab',vlan=10)
        subnet=self.request('POST',BASE+'/subnets',201,body)
        path=BASE+'/subnets/'+subnet['id']
        self.request('POST',BASE+'/subnets',409,{**body,'cidr':'192.0.2.0/25'})
        self.request('PUT',path,200,{**body,'name':'Updated'})
        self.create(ip_address='192.0.2.1')
        self.create(ip_address='192.0.2.1')
        reservation=self.request('POST',path+'/reservations',201,dict(address='192.0.2.2',label='Printer'))
        self.request('POST',path+'/reservations',409,dict(address='192.0.2.2',label='Duplicate'))
        self.request('POST',path+'/reservations',422,dict(address='192.0.2.255',label='Broadcast'))
        detail=self.request('GET',path,200)
        self.assertEqual((detail['occupied'],detail['conflicts'],detail['reserved']),(2,1,1))
        self.request('DELETE',path,409)
        self.request('DELETE',BASE+'/reservations/'+reservation['id'],204)
        self.request('DELETE',path,204)
    def test_permissions(self):
        body=dict(cidr='2001:db8::/64',name='IPv6')
        viewer=self.token_for('viewer')
        operator=self.token_for('operator')
        self.assertEqual(self.call('GET',BASE+'/subnets')[0],401)
        self.assertEqual(self.call('GET',BASE+'/subnets',viewer)[0],200)
        self.assertEqual(self.call('POST',BASE+'/subnets',viewer,body)[0],403)
        self.assertEqual(self.call('POST',BASE+'/subnets',operator,body,csrf=False)[0],403)
        status,row=self.call('POST',BASE+'/subnets',operator,body)
        self.assertEqual(status,201)
        self.assertEqual(self.call('DELETE',BASE+'/subnets/'+row['id'],operator)[0],403)
        self.request('DELETE',BASE+'/subnets/'+row['id'],204)
