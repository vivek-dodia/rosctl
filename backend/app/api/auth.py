from fastapi import APIRouter, HTTPException, status, Request
from sqlalchemy import select

from app.api.deps import DB
from app.core.security import verify_password, get_password_hash, create_access_token
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.system_logger import system_logger
from app.models import User
from app.schemas import LoginRequest, LoginResponse, UserCreate, UserResponse

router = APIRouter()


@router.post("/login", response_model=LoginResponse)
@limiter.limit(RATE_LIMITS["login"])
async def login(request: Request, login_request: LoginRequest, db: DB):
    """Authenticate user and return JWT token with user info."""
    result = await db.execute(select(User).where(User.username == login_request.username))
    user = result.scalar_one_or_none()

    if user is None or not verify_password(login_request.password, user.password_hash):
        # Log failed login attempt
        await system_logger.warning(
            category="auth",
            message="Failed login attempt",
            details={"username": login_request.username, "reason": "invalid_credentials"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        await system_logger.warning(
            category="auth",
            message="Login attempt by inactive user",
            details={"username": login_request.username},
            user_id=user.id,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is inactive",
        )

    access_token = create_access_token(data={"sub": str(user.id), "username": user.username})

    # Log successful login
    await system_logger.info(
        category="auth",
        message="User logged in successfully",
        details={"username": user.username},
        user_id=user.id,
    )

    return LoginResponse(
        access_token=access_token,
        user=UserResponse.model_validate(user),
    )


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(RATE_LIMITS["register"])
async def register(request: Request, user_data: UserCreate, db: DB):
    """Register a new user. First user becomes admin."""
    # Check if username exists
    result = await db.execute(select(User).where(User.username == user_data.username))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already registered",
        )

    # Check if email exists
    if user_data.email:
        result = await db.execute(select(User).where(User.email == user_data.email))
        if result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already registered",
            )

    # Check if this is the first user (make them admin)
    result = await db.execute(select(User).limit(1))
    is_first_user = result.scalar_one_or_none() is None

    user = User(
        username=user_data.username,
        email=user_data.email,
        password_hash=get_password_hash(user_data.password),
        role="admin" if is_first_user else "operator",
    )

    db.add(user)
    await db.commit()
    await db.refresh(user)

    return user
