import asyncio
from datetime import datetime, timedelta
from typing import Annotated, Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from .auth import require_admin_role, require_analytics_role
from .database import get_database
from .models import (
    ActiveMembersQuery,
    ActiveMembersResponse,
    AdministratorSummaryResponse,
    AumResponse,
    NegativeWalletAlertsQuery,
    NegativeWalletAlertsResponse,
    RefreshNegativeWalletAlertsResponse,
    SectorAllocationQuery,
    SectorAllocationResponse,
    TopStocksQuery,
    TopTradedStocksResponse,
    TradingVolumeQuery,
    TradingVolumeResponse,
    object_ids_to_strings,
    parse_date_range,
    total_pages,
)

router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"],
    dependencies=[Depends(require_analytics_role)],
)


@router.get("/volume", response_model=TradingVolumeResponse)
async def get_trading_volume(
    query: Annotated[TradingVolumeQuery, Query()],
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    date_format = "%Y-%m" if query.granularity == "month" else "%Y-%m-%d"
    pipeline: list[dict[str, Any]] = [
        {
            "$match": {
                "stockId": ObjectId(query.stock_id),
                "createdAt": parse_date_range(query.from_date, query.to_date),
            },
        },
        {
            "$group": {
                "_id": {
                    "$dateToString": {
                        "format": date_format,
                        "date": "$createdAt",
                    },
                },
                "sharesTraded": {"$sum": "$quantity"},
                "totalValue": {"$sum": "$totalValue"},
            },
        },
        {
            "$project": {
                "_id": 0,
                "date": "$_id",
                "sharesTraded": 1,
                "totalValue": {"$round": ["$totalValue", 2]},
            },
        },
        {"$sort": {"date": 1}},
    ]

    return await aggregate_page(db, "orders", pipeline, query.page, query.limit)


@router.get("/stocks/top", response_model=TopTradedStocksResponse)
async def get_top_traded_stocks(
    query: Annotated[TopStocksQuery, Query()],
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    match: dict[str, Any] = {}
    date_filter = parse_date_range(query.from_date, query.to_date)
    if date_filter:
        match["createdAt"] = date_filter
    if query.ticker:
        match["ticker"] = query.ticker.strip().upper()

    pipeline: list[dict[str, Any]] = []
    if match:
        pipeline.append({"$match": match})

    pipeline.extend(
        [
            {
                "$group": {
                    "_id": "$stockId",
                    "ticker": {"$last": "$ticker"},
                    "tradeCount": {"$sum": 1},
                    "totalVolume": {"$sum": "$quantity"},
                },
            },
            {"$sort": {"tradeCount": -1, "totalVolume": -1, "ticker": 1}},
            {
                "$lookup": {
                    "from": "stocks",
                    "localField": "_id",
                    "foreignField": "_id",
                    "as": "stock",
                },
            },
            {"$unwind": {"path": "$stock", "preserveNullAndEmptyArrays": True}},
            {
                "$project": {
                    "_id": 0,
                    "stockId": {"$toString": "$_id"},
                    "ticker": 1,
                    "companyName": "$stock.companyName",
                    "tradeCount": 1,
                    "totalVolume": 1,
                },
            },
        ]
    )

    return await aggregate_page(db, "orders", pipeline, query.page, query.limit)


@router.get("/aum", response_model=AumResponse)
async def get_assets_under_management(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, float]:
    result = await db.wallets.aggregate(build_aum_pipeline()).to_list(length=1)
    return {"totalAum": round(result[0]["totalAum"], 2) if result else 0}


@router.get("/members/active", response_model=ActiveMembersResponse)
async def get_most_active_members(
    query: Annotated[ActiveMembersQuery, Query()],
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    match: dict[str, Any] = {
        "createdAt": {"$gte": datetime.utcnow() - timedelta(days=query.days)}
    }
    if query.member_id:
        match["memberId"] = ObjectId(query.member_id)

    pipeline: list[dict[str, Any]] = [
        {"$match": match},
        {
            "$group": {
                "_id": "$memberId",
                "tradeCount": {"$sum": 1},
            },
        },
        {"$sort": {"tradeCount": -1}},
        {
            "$lookup": {
                "from": "members",
                "localField": "_id",
                "foreignField": "_id",
                "as": "member",
            },
        },
        {"$unwind": {"path": "$member", "preserveNullAndEmptyArrays": True}},
        {
            "$project": {
                "_id": 0,
                "memberId": {"$toString": "$_id"},
                "displayName": "$member.fullName",
                "tradeCount": 1,
            },
        },
    ]

    return await aggregate_page(db, "orders", pipeline, query.page, query.limit)


@router.get("/sectors", response_model=SectorAllocationResponse)
async def get_sector_allocation(
    query: Annotated[SectorAllocationQuery, Query()],
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    aum_result = await db.wallets.aggregate(build_aum_pipeline()).to_list(length=1)
    total_aum = aum_result[0]["totalAum"] if aum_result else 0

    pipeline: list[dict[str, Any]] = [
        {"$match": {"quantity": {"$gt": 0}}},
        {
            "$lookup": {
                "from": "stocks",
                "localField": "stockId",
                "foreignField": "_id",
                "as": "stock",
            },
        },
        {"$unwind": "$stock"},
    ]
    if query.sector:
        pipeline.append({"$match": {"stock.sector": query.sector}})

    pipeline.extend(
        [
            {
                "$group": {
                    "_id": "$stock.sector",
                    "totalCurrentValue": {
                        "$sum": {"$multiply": ["$quantity", "$stock.currentPrice"]}
                    },
                },
            },
            {
                "$project": {
                    "_id": 0,
                    "sector": "$_id",
                    "totalCurrentValue": {"$round": ["$totalCurrentValue", 2]},
                    "percentageOfAum": {
                        "$cond": [
                            {"$gt": [total_aum, 0]},
                            {
                                "$round": [
                                    {"$multiply": [{"$divide": ["$totalCurrentValue", total_aum]}, 100]},
                                    2,
                                ],
                            },
                            0,
                        ],
                    },
                },
            },
            {"$sort": {"totalCurrentValue": -1, "sector": 1}},
        ]
    )

    return await aggregate_page(
        db, "portfoliopositions", pipeline, query.page, query.limit
    )


@router.get(
    "/admin/summary",
    response_model=AdministratorSummaryResponse,
    dependencies=[Depends(require_admin_role)],
)
async def get_administrator_summary(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    now = datetime.utcnow()
    current_month_start = datetime(now.year, now.month, 1)
    previous_month = 12 if now.month == 1 else now.month - 1
    previous_year = now.year - 1 if now.month == 1 else now.year
    previous_month_start = datetime(previous_year, previous_month, 1)

    total_registered_members = await db.members.count_documents({})
    current_month_members = await db.members.count_documents(
        {"createdAt": {"$gte": current_month_start}}
    )
    previous_month_members = await db.members.count_documents(
        {"createdAt": {"$gte": previous_month_start, "$lt": current_month_start}}
    )
    pending_withdrawals = await db.withdrawalrequests.count_documents(
        {"status": "pending"}
    )
    negative_alerts = await list_negative_wallet_alerts(
        db,
        NegativeWalletAlertsQuery(page=1, limit=100),
    )
    growth_rate = (
        round(
            ((current_month_members - previous_month_members) / previous_month_members)
            * 100,
            2,
        )
        if previous_month_members > 0
        else 100
        if current_month_members > 0
        else 0
    )

    return {
        "totalRegisteredMembers": total_registered_members,
        "currentMonthMembers": current_month_members,
        "previousMonthMembers": previous_month_members,
        "monthOverMonthGrowthRate": growth_rate,
        "pendingWithdrawalRequests": pending_withdrawals,
        "negativeWalletAlertCount": negative_alerts["total"],
        "negativeWalletAlerts": negative_alerts["data"],
    }


@router.get(
    "/admin/negative-wallets",
    response_model=NegativeWalletAlertsResponse,
    dependencies=[Depends(require_admin_role)],
)
async def get_negative_wallet_alerts(
    query: Annotated[NegativeWalletAlertsQuery, Query()],
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    return await list_negative_wallet_alerts(db, query)


@router.post(
    "/admin/negative-wallets/refresh",
    response_model=RefreshNegativeWalletAlertsResponse,
    dependencies=[Depends(require_admin_role)],
)
async def refresh_negative_wallet_alerts(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_database)],
) -> dict[str, Any]:
    active_count = await refresh_negative_wallet_alert_documents(db)
    return {"refreshed": True, "activeAlertCount": active_count}


async def refresh_negative_wallet_alert_documents(
    db: AsyncIOMotorDatabase,
) -> int:
    detected_at = datetime.utcnow()
    negative_wallets = await db.wallets.find(
        {"balance": {"$lt": 0}},
        {"_id": 1, "memberId": 1, "balance": 1},
    ).to_list(length=None)

    await db.negativewalletalerts.update_many(
        {"isActive": True},
        {"$set": {"isActive": False}},
    )

    if negative_wallets:
        await db.negativewalletalerts.insert_many(
            [
                {
                    "memberId": wallet["memberId"],
                    "walletId": wallet["_id"],
                    "balance": wallet["balance"],
                    "detectedAt": detected_at,
                    "isActive": True,
                    "createdAt": detected_at,
                    "updatedAt": detected_at,
                }
                for wallet in negative_wallets
            ]
        )

    return len(negative_wallets)


async def run_negative_wallet_refresh_scheduler(
    db: AsyncIOMotorDatabase,
) -> None:
    while True:
        now = datetime.now().astimezone()
        tomorrow = now.date() + timedelta(days=1)
        next_midnight = datetime.combine(
            tomorrow,
            datetime.min.time(),
            tzinfo=now.tzinfo,
        )
        await asyncio.sleep((next_midnight - now).total_seconds())
        await refresh_negative_wallet_alert_documents(db)


async def list_negative_wallet_alerts(
    db: AsyncIOMotorDatabase,
    query: NegativeWalletAlertsQuery,
) -> dict[str, Any]:
    match: dict[str, Any] = {"isActive": True}
    if query.member_id:
        match["memberId"] = ObjectId(query.member_id)

    pipeline: list[dict[str, Any]] = [
        {"$match": match},
        {"$sort": {"balance": 1, "detectedAt": -1}},
        {
            "$lookup": {
                "from": "members",
                "localField": "memberId",
                "foreignField": "_id",
                "as": "member",
            },
        },
        {"$unwind": {"path": "$member", "preserveNullAndEmptyArrays": True}},
        {
            "$project": {
                "_id": {"$toString": "$_id"},
                "memberId": {"$toString": "$memberId"},
                "walletId": {"$toString": "$walletId"},
                "balance": 1,
                "detectedAt": 1,
                "isActive": 1,
                "member": {
                    "_id": {"$toString": "$member._id"},
                    "fullName": "$member.fullName",
                    "email": "$member.email",
                    "status": "$member.status",
                },
            },
        },
    ]

    return await aggregate_page(
        db, "negativewalletalerts", pipeline, query.page, query.limit
    )


async def aggregate_page(
    db: AsyncIOMotorDatabase,
    collection_name: str,
    pipeline: list[dict[str, Any]],
    page: int,
    limit: int,
) -> dict[str, Any]:
    skip = (page - 1) * limit
    [result] = await db[collection_name].aggregate(
        [
            *pipeline,
            {
                "$facet": {
                    "metadata": [{"$count": "total"}],
                    "data": [{"$skip": skip}, {"$limit": limit}],
                },
            },
        ]
    ).to_list(length=1)
    total = result["metadata"][0]["total"] if result["metadata"] else 0

    return {
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": total_pages(total, limit),
        "data": object_ids_to_strings(result["data"]),
    }


def build_aum_pipeline() -> list[dict[str, Any]]:
    return [
        {"$project": {"value": "$balance"}},
        {
            "$unionWith": {
                "coll": "portfoliopositions",
                "pipeline": [
                    {"$match": {"quantity": {"$gt": 0}}},
                    {
                        "$lookup": {
                            "from": "stocks",
                            "localField": "stockId",
                            "foreignField": "_id",
                            "as": "stock",
                        },
                    },
                    {"$unwind": "$stock"},
                    {
                        "$project": {
                            "value": {
                                "$multiply": ["$quantity", "$stock.currentPrice"]
                            }
                        },
                    },
                ],
            },
        },
        {"$group": {"_id": None, "totalAum": {"$sum": "$value"}}},
        {"$project": {"_id": 0, "totalAum": {"$round": ["$totalAum", 2]}}},
    ]
