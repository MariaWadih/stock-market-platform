from datetime import date, datetime, time
from enum import StrEnum
from typing import Any

from bson import ObjectId
from fastapi import HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Granularity(StrEnum):
    day = "day"
    month = "month"


class PaginationQuery(BaseModel):
    page: int = Field(default=1, ge=1)
    limit: int = Field(default=20, ge=1, le=100)

    @property
    def skip(self) -> int:
        return (self.page - 1) * self.limit


class TradingVolumeQuery(PaginationQuery):
    model_config = ConfigDict(populate_by_name=True)

    stock_id: str
    granularity: Granularity
    from_date: date = Field(alias="from")
    to_date: date = Field(alias="to")

    @field_validator("stock_id")
    @classmethod
    def validate_stock_id(cls, value: str) -> str:
        validate_object_id(value, "stock_id")
        return value


class TopStocksQuery(PaginationQuery):
    model_config = ConfigDict(populate_by_name=True)

    ticker: str | None = None
    from_date: date | None = Field(default=None, alias="from")
    to_date: date | None = Field(default=None, alias="to")


class ActiveMembersQuery(PaginationQuery):
    days: int = Field(default=30, ge=1, le=365)
    member_id: str | None = None

    @field_validator("member_id")
    @classmethod
    def validate_member_id(cls, value: str | None) -> str | None:
        if value is not None:
            validate_object_id(value, "member_id")
        return value


class SectorAllocationQuery(PaginationQuery):
    sector: str | None = None


class NegativeWalletAlertsQuery(PaginationQuery):
    member_id: str | None = None

    @field_validator("member_id")
    @classmethod
    def validate_member_id(cls, value: str | None) -> str | None:
        if value is not None:
            validate_object_id(value, "member_id")
        return value


class PaginatedResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[Any]


class TradingVolumeItem(BaseModel):
    date: str
    sharesTraded: float
    totalValue: float


class TradingVolumeResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[TradingVolumeItem]


class TopTradedStockItem(BaseModel):
    stockId: str
    ticker: str
    companyName: str | None = None
    tradeCount: int
    totalVolume: float


class TopTradedStocksResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[TopTradedStockItem]


class AumResponse(BaseModel):
    totalAum: float


class ActiveMemberItem(BaseModel):
    memberId: str
    displayName: str | None = None
    tradeCount: int


class ActiveMembersResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[ActiveMemberItem]


class SectorAllocationItem(BaseModel):
    sector: str
    totalCurrentValue: float
    percentageOfAum: float


class SectorAllocationResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[SectorAllocationItem]


class MemberSnapshot(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str | None = Field(default=None, alias="_id")
    fullName: str | None = None
    email: str | None = None
    status: str | None = None


class NegativeWalletAlertItem(BaseModel):
    id: str | None = Field(default=None, alias="_id")
    memberId: str
    walletId: str
    balance: float
    detectedAt: datetime
    isActive: bool
    member: MemberSnapshot | None = None


class NegativeWalletAlertsResponse(BaseModel):
    page: int
    limit: int
    total: int
    totalPages: int
    data: list[NegativeWalletAlertItem]


class AdministratorSummaryResponse(BaseModel):
    totalRegisteredMembers: int
    currentMonthMembers: int
    previousMonthMembers: int
    monthOverMonthGrowthRate: float
    pendingWithdrawalRequests: int
    negativeWalletAlertCount: int
    negativeWalletAlerts: list[NegativeWalletAlertItem]


class RefreshNegativeWalletAlertsResponse(BaseModel):
    refreshed: bool
    activeAlertCount: int


def validate_object_id(value: str, field_name: str) -> None:
    if not ObjectId.is_valid(value):
        raise ValueError(f"{field_name} must be a valid MongoDB ObjectId")


def parse_date_range(from_date: date | None, to_date: date | None) -> dict[str, datetime]:
    date_filter: dict[str, datetime] = {}
    if from_date is not None:
        date_filter["$gte"] = datetime.combine(from_date, time.min)
    if to_date is not None:
        date_filter["$lte"] = datetime.combine(to_date, time.max)
    if "$gte" in date_filter and "$lte" in date_filter and date_filter["$gte"] > date_filter["$lte"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from must be before or equal to to",
        )
    return date_filter


def object_ids_to_strings(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, list):
        return [object_ids_to_strings(item) for item in value]
    if isinstance(value, dict):
        return {key: object_ids_to_strings(item) for key, item in value.items()}
    return value


def total_pages(total: int, limit: int) -> int:
    return (total + limit - 1) // limit if total > 0 else 0
