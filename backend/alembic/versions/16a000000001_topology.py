"""Store manual topology connections and inventory positions."""
from alembic import op
import sqlalchemy as sa

revision = "16a000000001"
down_revision = "15a000000001"
branch_labels = None
depends_on = None


def timestamps():
    return [sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())
            for name in ("created_at", "updated_at")]


def endpoint(name, **kwargs):
    return sa.Column(name, sa.Uuid(), sa.ForeignKey("devices.id", ondelete="CASCADE"),
                     nullable=False, **kwargs)


def upgrade():
    op.create_table("topology_positions", endpoint("device_id", primary_key=True),
                    sa.Column("x", sa.Float(), nullable=False), sa.Column("y", sa.Float(), nullable=False),
                    sa.CheckConstraint("abs(x) <= 10000000 AND abs(y) <= 10000000", name="ck_topology_coordinates"),
                    *timestamps())
    op.create_table("topology_connections",
                    sa.Column("id", sa.Uuid(), primary_key=True, server_default=sa.func.gen_random_uuid()),
                    endpoint("source"), endpoint("target"),
                    *(sa.Column(name, sa.String(size), nullable=False) for name, size in
                      (("kind", 20), ("origin", 20), ("description", 200),
                       ("source_interface", 64), ("target_interface", 64))),
                    sa.CheckConstraint("source <> target", name="ck_topology_endpoints"), *timestamps())
    for column in ("source", "target"):
        op.create_index("ix_topology_connections_" + column, "topology_connections", [column])
    op.create_index("uq_topology_pair", "topology_connections",
                    [sa.text("least(source, target)"), sa.text("greatest(source, target)")], unique=True)


def downgrade():
    op.drop_table("topology_connections")
    op.drop_table("topology_positions")
