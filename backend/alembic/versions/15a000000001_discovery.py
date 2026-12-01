"""Discovery history."""
from alembic import op
import sqlalchemy as sa
revision = "15a000000001"
down_revision = "14a000000001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("discovery_scans", sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("network", sa.String(43), nullable=False), sa.Column("username", sa.String(64), nullable=False),
        sa.Column("status", sa.String(16), nullable=False), sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("completed", sa.Integer(), nullable=False), sa.Column("results", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))


def downgrade():
    op.drop_table("discovery_scans")
