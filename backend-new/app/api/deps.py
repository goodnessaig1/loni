from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from app.core.database import get_db
from app.core.config import settings
from app.core.security import ALGORITHM
from app.modules.users.models import User

security = HTTPBearer()

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: AsyncSession = Depends(get_db)) -> User:
    token = credentials.credentials
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if user_id is None:
            raise credentials_exception
        if payload.get("typ") is not None:
            # A WebSocket ticket (or any other special-purpose token) is not an API credential.
            raise credentials_exception
    except JWTError:
        raise credentials_exception
        

    result = await db.execute(
        select(User)
        .options(selectinload(User.nurse_profile), selectinload(User.driver_profile))
        .where(User.id == user_id)
    )
    user = result.scalar_one_or_none()
    if user is None:
        raise credentials_exception
    if is_suspended_member(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="Your account has been suspended. Please contact LONI support.")
    return user


def is_suspended_member(user: User) -> bool:
    """A suspended mother or partner is locked out. Nurses and drivers keep read access: the nurse app shows a
    rejected/suspended application from /users/me, and call answering already refuses non-active nurses."""
    from app.modules.users.models import AccountStatusEnum, UserTypeEnum
    return (user.account_status == AccountStatusEnum.suspended
            and user.user_type not in (UserTypeEnum.nurse, UserTypeEnum.driver))

# Admin endpoints are guarded by staff accounts and permissions: see app/modules/staff/deps.py.
