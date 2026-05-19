from enum import StrEnum
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from .config import settings


class CmsRole(StrEnum):
    administrator = "administrator"
    analyst = "analyst"
    support_agent = "support_agent"


class AuthenticatedUser(BaseModel):
    sub: str
    email: str
    type: str
    role: CmsRole | None = None


bearer = HTTPBearer(auto_error=True)


def require_cms_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
) -> AuthenticatedUser:
    if not settings.jwt_access_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="JWT_ACCESS_SECRET is not configured",
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_access_secret,
            algorithms=["HS256"],
        )
        user = AuthenticatedUser.model_validate(payload)
    except jwt.PyJWTError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from error

    if user.type != "cms":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only CMS users can access analytics",
        )

    return user


def require_analytics_role(
    user: Annotated[AuthenticatedUser, Depends(require_cms_user)],
) -> AuthenticatedUser:
    if user.role not in {CmsRole.administrator, CmsRole.analyst}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient CMS role",
        )

    return user


def require_admin_role(
    user: Annotated[AuthenticatedUser, Depends(require_cms_user)],
) -> AuthenticatedUser:
    if user.role != CmsRole.administrator:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required",
        )

    return user
