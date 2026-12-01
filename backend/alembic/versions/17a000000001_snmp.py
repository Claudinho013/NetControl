"""SNMP profiles and samples."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
revision = '17a000000001'
down_revision = '16a000000001'
branch_labels = None
depends_on = None

def upgrade():
    op.create_table('snmp_profiles', sa.Column('device_id', sa.Uuid(), sa.ForeignKey('devices.id', ondelete='CASCADE'), primary_key=True), sa.Column('credential_ref', sa.String(64), nullable=False), sa.Column('port', sa.Integer(), nullable=False), sa.Column('enabled', sa.Boolean(), nullable=False))
    op.create_table('snmp_samples', sa.Column('id', sa.Uuid(), primary_key=True, server_default=sa.func.gen_random_uuid()), sa.Column('device_id', sa.Uuid(), sa.ForeignKey('devices.id', ondelete='CASCADE'), nullable=False), sa.Column('collected_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()), sa.Column('status', sa.String(20), nullable=False), sa.Column('metrics', JSONB(), nullable=False))
    op.create_index('ix_snmp_samples_device_time', 'snmp_samples', ['device_id', 'collected_at'])

def downgrade():
    op.drop_table('snmp_samples')
    op.drop_table('snmp_profiles')
