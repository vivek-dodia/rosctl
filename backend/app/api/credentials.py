"""
Credential Sets API - manages encrypted credentials for device connections.
"""
from fastapi import APIRouter, HTTPException, status, Request
from sqlalchemy import select

from app.api.deps import DB, CurrentAdmin
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.security import encrypt_credential
from app.models.credential import CredentialSet
from app.schemas.credential import (
    CredentialSetCreate,
    CredentialSetResponse,
    CredentialSetListResponse,
)

router = APIRouter()


@router.get("", response_model=CredentialSetListResponse)
async def list_credential_sets(
    db: DB,
    current_user: CurrentAdmin,
    credential_type: str | None = None,
):
    """List all credential sets. Password is never returned. Requires admin role."""
    query = select(CredentialSet)
    if credential_type:
        query = query.where(CredentialSet.credential_type == credential_type)
    query = query.order_by(CredentialSet.name)

    result = await db.execute(query)
    credentials = result.scalars().all()

    return CredentialSetListResponse(
        credentials=[CredentialSetResponse.model_validate(c) for c in credentials],
        total=len(credentials)
    )


@router.post("", response_model=CredentialSetResponse, status_code=status.HTTP_201_CREATED)
async def create_credential_set(
    data: CredentialSetCreate,
    db: DB,
    current_user: CurrentAdmin,
):
    """Create a new credential set. Requires admin role."""
    # Check if name already exists
    result = await db.execute(select(CredentialSet).where(CredentialSet.name == data.name))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Credential set with name '{data.name}' already exists"
        )

    credential = CredentialSet(
        name=data.name,
        username=data.username,
        encrypted_password=encrypt_credential(data.password),
        credential_type=data.credential_type,
        description=data.description,
    )
    db.add(credential)
    await db.commit()
    await db.refresh(credential)

    return credential


@router.get("/{credential_id}", response_model=CredentialSetResponse)
async def get_credential_set(
    credential_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """Get a specific credential set. Password is never returned. Requires admin role."""
    result = await db.execute(select(CredentialSet).where(CredentialSet.id == credential_id))
    credential = result.scalar_one_or_none()
    if not credential:
        raise HTTPException(status_code=404, detail="Credential set not found")
    return credential


@router.delete("/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_credential_set(
    request: Request,
    credential_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """Delete a credential set. Requires admin role."""
    result = await db.execute(select(CredentialSet).where(CredentialSet.id == credential_id))
    credential = result.scalar_one_or_none()
    if not credential:
        raise HTTPException(status_code=404, detail="Credential set not found")

    await db.delete(credential)
    await db.commit()
