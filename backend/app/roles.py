from typing import Literal, get_args

UserRole = Literal['admin', 'data_steward', 'data_owner', 'viewer']
VALID_ROLES = frozenset(get_args(UserRole))
