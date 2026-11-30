"""Authentication tables."""
from alembic import op
import sqlalchemy as sa
revision = '14a000000001'
down_revision = '825ab62a7d59'
branch_labels = None
depends_on = None

def upgrade():
    op.create_table('auth_users', sa.Column('username', sa.String(64), primary_key=True), sa.Column('password_hash', sa.String(512), nullable=False), sa.Column('role', sa.String(20), nullable=False), sa.Column('active', sa.Boolean(), nullable=False), sa.CheckConstraint("role IN ('administrator','operator','viewer')", name='ck_auth_role'))
    op.create_table('auth_sessions', sa.Column('digest', sa.String(64), primary_key=True), sa.Column('username', sa.String(64), sa.ForeignKey('auth_users.username', ondelete='CASCADE'), nullable=False), sa.Column('expires', sa.DateTime(timezone=True), nullable=False))
    op.create_index('ix_auth_sessions_username', 'auth_sessions', ['username'])
    op.create_table('auth_events', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('username', sa.String(64), nullable=False), sa.Column('event', sa.String(40), nullable=False), sa.Column('created', sa.DateTime(timezone=True), nullable=False))
    op.create_index('ix_auth_events_created', 'auth_events', ['created'])

def downgrade():
    op.drop_table('auth_events')
    op.drop_table('auth_sessions')
    op.drop_table('auth_users')
