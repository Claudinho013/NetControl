"""coordinate ICMP admissions

Revision ID: 825ab62a7d59
Revises: 66e859544991
Create Date: 2026-11-27 13:30:51.832908

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '825ab62a7d59'
down_revision: Union[str, Sequence[str], None] = '66e859544991'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'icmp_admissions',
        sa.Column('id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('host', postgresql.INET(), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('lane', sa.Integer(), nullable=False),
        sa.Column('released', sa.Boolean(), nullable=False),
        sa.CheckConstraint('id BETWEEN 0 AND 11', name='ck_icmp_admission_id'),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('icmp_admissions')
