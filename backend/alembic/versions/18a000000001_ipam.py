"""IPAM subnets and reservations."""
from alembic import op
import sqlalchemy as sa
revision = '18a000000001'
down_revision = '17a000000001'
branch_labels = None
depends_on = None

def upgrade():
    op.create_table('ipam_subnets', sa.Column('id', sa.Uuid(), primary_key=True, server_default=sa.func.gen_random_uuid()), sa.Column('cidr', sa.String(43), nullable=False, unique=True), sa.Column('name', sa.String(150), nullable=False), sa.Column('vlan', sa.Integer()), sa.CheckConstraint('vlan BETWEEN 1 AND 4094', name='ck_ipam_vlan'))
    op.create_table('ipam_reservations', sa.Column('id', sa.Uuid(), primary_key=True, server_default=sa.func.gen_random_uuid()), sa.Column('subnet_id', sa.Uuid(), sa.ForeignKey('ipam_subnets.id', ondelete='CASCADE'), nullable=False), sa.Column('address', sa.String(39), nullable=False), sa.Column('label', sa.String(150), nullable=False), sa.UniqueConstraint('subnet_id', 'address', name='uq_ipam_reservation'))

def downgrade():
    op.drop_table('ipam_reservations')
    op.drop_table('ipam_subnets')
