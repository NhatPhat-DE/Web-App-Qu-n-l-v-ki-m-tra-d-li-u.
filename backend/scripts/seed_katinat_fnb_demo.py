"""Seed realistic Katinat Coffee & Tea House F&B demo data (1 Brand, 5 Branches, 5 Datasets, 18 Batches, ~1,850+ rows).

Constraints respected:
- Does NOT modify the 16-table DB schema or migrations.
- Moves pre-existing BUSINESS datasets to TEST so Dashboard BUSINESS shows only Katinat F&B data.
- Reproducible & idempotent (safe to re-run without duplicating records).
- Synthetic Vietnamese F&B data only, no real PII.
"""
from __future__ import annotations

import csv
import io
import random
import sys
from datetime import date, timedelta
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import select, text, update

from app.models import Dataset, DatasetColumn, QualityViolation, Store, User
from app.services import (
    batch_dashboard,
    csv_reader,
    data_batches,
    dataset_import,
    dataset_metadata,
    manual_handling,
    quality_execution,
    quality_rules,
    suppliers,
)
from app.services.quality_rules import rule_connection

EMAIL_REGEX = r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"
NCC_REGEX = r"NCC-[0-9]{3}"

BRAND_NAME = "Katinat Coffee & Tea House"
TARGET_STORES = [
    ("CN_TNP", "Chi nhánh Tăng Nhơn Phú (TP. Thủ Đức)"),
    ("CN_LD", "Chi nhánh Lê Duẩn (Quận 1)"),
    ("CN_NH", "Chi nhánh Nguyễn Huệ (Quận 1)"),
    ("CN_HBT", "Chi nhánh Hai Bà Trưng (Quận 3)"),
    ("CN_DK", "Chi nhánh Đồng Khởi (Quận 1)"),
]
TARGET_STORE_CODES = {code for code, _ in TARGET_STORES}

KATINAT_DATASET_NAMES = [
    "Kiểm kê tồn kho nguyên vật liệu cuối ngày",
    "Doanh thu bán hàng theo ca",
    "Phiếu nhập nguyên liệu chi nhánh",
    "Danh mục món ăn & đồ uống",
    "Phản hồi chất lượng khách hàng",
]

# --- Synthetic Vietnamese F&B reference catalogs ---

INGREDIENTS = [
    ("Cà phê hạt Arabica Cầu Đất", "kg"),
    ("Cà phê hạt Robusta Buôn Ma Thuột", "kg"),
    ("Trà Ô Long Nướng đặc sản", "kg"),
    ("Trà Lài Thượng Hạng", "kg"),
    ("Trà Đen Assam nguyên lá", "kg"),
    ("Sữa tươi thanh trùng Dalatmilk", "lit"),
    ("Sữa đặc có đường nguyên kem", "hop"),
    ("Kem béo thực vật pha chế", "hop"),
    ("Syrup Đào Vàng Pháp", "chai"),
    ("Syrup Vải Thiều nhiệt đới", "chai"),
    ("Syrup Caramel muối biển", "chai"),
    ("Trân châu hoàng kim tươi", "tui"),
    ("Trân châu trắng giòn", "tui"),
    ("Bột Matcha Uji Nhật Bản", "goi"),
    ("Bột Cacao nguyên chất", "goi"),
    ("Mứt Chôm Chôm nhiệt đới", "hop"),
    ("Mứt Dâu Tây Đà Lạt", "hop"),
    ("Mứt Xoài Cát Hòa Lộc", "hop"),
    ("Bơ Sáp Đắk Lắk cấp đông", "kg"),
    ("Đường nước tinh luyện", "lit"),
    ("Chanh vàng tươi nhập khẩu", "kg"),
    ("Cam vàng Navel tươi", "kg"),
    ("Bánh Croissant bơ Pháp đông lạnh", "hop"),
    ("Bánh Tiramisu cacao khay", "hop"),
    ("Ly nhựa PP 500ml in logo", "tui"),
    ("Ly giấy Kraft nóng 360ml", "tui"),
    ("Nắp cầu PET 95mm", "tui"),
    ("Ống hút giấy thân thiện môi trường", "hop"),
    ("Đá viên tinh khiết đóng bao", "tui"),
    ("Thạch dừa non vị lá dứa", "hop"),
]

MENU_ITEMS = [
    ("Cà phê Sữa Đá Katinat", "CA_PHE", 42000),
    ("Bạc Xỉu Kem Sữa", "CA_PHE", 49000),
    ("Cà phê Latte Hạnh Nhân", "CA_PHE", 59000),
    ("Americano Đá", "CA_PHE", 45000),
    ("Cappuccino Nóng", "CA_PHE", 55000),
    ("Cold Brew Cam Sả", "CA_PHE", 62000),
    ("Trà Sữa Chôm Chôm", "TRA_SUA", 65000),
    ("Trà Sữa Ô Long Nướng", "TRA_SUA", 55000),
    ("Trà Sữa Ô Long Ba Lá", "TRA_SUA", 58000),
    ("Trà Sữa Lài Sữa Tươi", "TRA_SUA", 54000),
    ("Matcha Latte Kem Cheese", "TRA_SUA", 64000),
    ("Trà Đào Hồng Đài", "TRA_TRAI_CAY", 59000),
    ("Trà Vải Nhiệt Đới", "TRA_TRAI_CAY", 59000),
    ("Trà Bơ Già Dừa Non", "TRA_TRAI_CAY", 69000),
    ("Trà Xoài Kem Phô Mai", "TRA_TRAI_CAY", 65000),
    ("Trà Dâu Tằm Đá Xay", "TRA_TRAI_CAY", 62000),
    ("Croissant Bơ Pháp", "BANH_NGOT", 45000),
    ("Croissant Trứng Muối", "BANH_NGOT", 52000),
    ("Bánh Tiramisu Cacao", "BANH_NGOT", 58000),
    ("Bánh Phô Mai Cháy Basque", "BANH_NGOT", 62000),
    ("Trân Châu Hoàng Kim", "TOPPING", 12000),
    ("Trân Châu Trắng Giòn", "TOPPING", 12000),
    ("Kem Phô Mai Mặn", "TOPPING", 15000),
    ("Thạch Ô Long", "TOPPING", 12000),
    ("Pudding Trứng", "TOPPING", 15000),
]

STAFF_EMAILS = [
    "an.nguyen@katinat-demo.vn",
    "binh.tran@katinat-demo.vn",
    "chi.le@katinat-demo.vn",
    "duy.pham@katinat-demo.vn",
    "ha.vu@katinat-demo.vn",
    "huy.hoang@katinat-demo.vn",
    "lan.do@katinat-demo.vn",
    "minh.ngo@katinat-demo.vn",
    "ngoc.bui@katinat-demo.vn",
    "phuc.dang@katinat-demo.vn",
]

CUSTOMER_HANDLES = [
    "khach.an", "khach.bao", "khach.chau", "khach.dung", "khach.giang",
    "khach.hanh", "khach.khanh", "khach.linh", "khach.mai", "khach.nam",
    "khach.oanh", "khach.phuong", "khach.quang", "khach.son", "khach.thao",
    "khach.trinh", "khach.tuan", "khach.uyen", "khach.vy", "khach.yen",
]

SHIFTS = ["CA_SANG", "CA_CHIEU", "CA_TOI"]
PAYMENTS = ["TIEN_MAT", "CHUYEN_KHOAN", "THE_POS", "VI_DIEN_TU"]
CHANNELS = ["TAI_QUAN", "MANG_DI", "GRABFOOD", "SHOPEEFOOD", "APP_KATINAT"]
MENU_STATUSES = ["DANG_BAN", "TAM_NGUNG", "THEO_MUA"]
INVENTORY_NOTES = [
    "Bảo quản kho mát ổn định",
    "Đã đối chiếu sổ giao ca",
    "Tồn kho đạt mức an toàn",
    "Cần đặt bổ sung vào sáng mai",
    "Kiểm đếm đủ theo định mức",
]


def to_csv_bytes(headers: list[str], rows: list[list[object]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for r in rows:
        writer.writerow(r)
    return buf.getvalue().encode("utf-8-sig")


# --- Row generators (deterministic clean + controlled error injection) ---

def gen_inventory_rows(rng: random.Random, count: int, prefix: str, base_date: date, error_count: int) -> list[list[object]]:
    rows: list[list[object]] = []
    for i in range(1, count + 1):
        name, unit = INGREDIENTS[(i - 1) % len(INGREDIENTS)]
        lot_tag = f"Lô {((i - 1) // len(INGREDIENTS)) + 1}"
        sku = f"NL-{prefix}-{i:04d}"
        qty = round(rng.uniform(4.5, 180.0), 1)
        d_str = (base_date - timedelta(days=rng.randint(0, 6))).isoformat()
        note = rng.choice(INVENTORY_NOTES)
        rows.append([sku, f"{name} ({lot_tag})", unit, qty, d_str, note])

    if error_count > 0:
        err_indices = sorted(rng.sample(range(count), min(error_count, count)))
        for k, idx in enumerate(err_indices):
            kind = k % 5
            if kind == 0:
                rows[idx][3] = round(-rng.uniform(2.0, 25.0), 1)  # negative quantity
            elif kind == 1:
                rows[idx][2] = rng.choice(["thung_le", "gram", "binh"])  # invalid unit
            elif kind == 2:
                rows[idx][4] = "12/12/2026"  # invalid date format
            elif kind == 3:
                rows[idx][0] = ""  # missing SKU
            else:
                # duplicate SKU with a clean earlier row + out-of-range qty for multi-violation row
                rows[idx][0] = rows[0][0]
                rows[idx][3] = 750.0
    return rows


def gen_sales_rows(rng: random.Random, count: int, prefix: str, base_date: date, error_count: int) -> list[list[object]]:
    rows: list[list[object]] = []
    for i in range(1, count + 1):
        tx_id = f"HD-{prefix}-{i:05d}"
        d_str = (base_date - timedelta(days=rng.randint(0, 6))).isoformat()
        shift = rng.choice(SHIFTS)
        revenue = rng.randrange(45000, 1450000, 5000)
        pay = rng.choice(PAYMENTS)
        email = rng.choice(STAFF_EMAILS)
        rows.append([tx_id, d_str, shift, revenue, pay, email])

    if error_count > 0:
        err_indices = sorted(rng.sample(range(count), min(error_count, count)))
        for k, idx in enumerate(err_indices):
            kind = k % 5
            if kind == 0:
                rows[idx][3] = -rng.randrange(25000, 180000, 5000)  # negative revenue
            elif kind == 1:
                rows[idx][5] = f"thungan_{idx}_sai_email"  # invalid email
            elif kind == 2:
                rows[idx][2] = "CA_DEM"  # invalid shift
            elif kind == 3:
                rows[idx][1] = "2026/12/09"  # invalid date format
            else:
                rows[idx][0] = ""  # missing tx_id + bad email (2 violations on 1 row)
                rows[idx][5] = "pos-khong-hop-le"
    return rows


def gen_purchase_rows(rng: random.Random, count: int, prefix: str, base_date: date, error_count: int) -> list[list[object]]:
    rows: list[list[object]] = []
    for i in range(1, count + 1):
        slip = f"PN-{prefix}-{i:04d}"
        supplier = f"NCC-{rng.randint(101, 145):03d}"
        sku = f"NL-STD-{rng.randint(1, 60):03d}"
        qty = rng.randint(5, 120)
        unit_price = rng.randrange(25000, 650000, 5000)
        d_str = (base_date - timedelta(days=rng.randint(0, 10))).isoformat()
        rows.append([slip, supplier, sku, qty, unit_price, d_str])

    if error_count > 0:
        err_indices = sorted(rng.sample(range(count), min(error_count, count)))
        for k, idx in enumerate(err_indices):
            kind = k % 5
            if kind == 0:
                rows[idx][1] = f"SUP-{idx:02d}"  # invalid NCC pattern
            elif kind == 1:
                rows[idx][3] = f"{rng.randint(5, 30)}.5"  # non-integer quantity
            elif kind == 2:
                rows[idx][4] = -45000  # negative unit price
            elif kind == 3:
                rows[idx][5] = "08-12-2026"  # invalid date
            else:
                rows[idx][0] = rows[0][0]  # duplicate slip
                rows[idx][4] = 0  # price below min 1000
    return rows


def gen_menu_rows(rng: random.Random, count: int, prefix: str, error_count: int) -> list[list[object]]:
    sizes = ["Size M", "Size L", "Nóng", "Đá ít đường"]
    rows: list[list[object]] = []
    for i in range(1, count + 1):
        base_name, group, base_price = MENU_ITEMS[(i - 1) % len(MENU_ITEMS)]
        variant = sizes[((i - 1) // len(MENU_ITEMS)) % len(sizes)]
        code = f"KT-{prefix}-{i:03d}"
        price = base_price + (6000 if variant == "Size L" else 0)
        status = MENU_STATUSES[0] if i % 7 != 0 else rng.choice(MENU_STATUSES[1:])
        rows.append([code, f"{base_name} ({variant})", group, price, status])

    if error_count > 0:
        err_indices = sorted(rng.sample(range(count), min(error_count, count)))
        for k, idx in enumerate(err_indices):
            kind = k % 4
            if kind == 0:
                rows[idx][1] = ""  # missing item name
            elif kind == 1:
                rows[idx][2] = "DO_UONG_KHAC"  # invalid category
            elif kind == 2:
                rows[idx][3] = "55000.5"  # non-integer price
            else:
                rows[idx][3] = 5000  # price below min 10000
    return rows


def gen_feedback_rows(rng: random.Random, count: int, prefix: str, base_date: date, error_count: int) -> list[list[object]]:
    rows: list[list[object]] = []
    for i in range(1, count + 1):
        fb_id = f"PH-{prefix}-{i:04d}"
        d_str = (base_date - timedelta(days=rng.randint(0, 12))).isoformat()
        score = rng.choices([3, 4, 5], weights=[15, 35, 50], k=1)[0]
        channel = rng.choice(CHANNELS)
        handle = CUSTOMER_HANDLES[i % len(CUSTOMER_HANDLES)]
        email = f"{handle}.{i}@example.vn"
        rows.append([fb_id, d_str, score, channel, email])

    if error_count > 0:
        err_indices = sorted(rng.sample(range(count), min(error_count, count)))
        for k, idx in enumerate(err_indices):
            kind = k % 4
            if kind == 0:
                rows[idx][2] = rng.choice([0, 6, 9])  # score outside 1..5
            elif kind == 1:
                rows[idx][3] = "ZALO_MINIAPP"  # invalid channel
            elif kind == 2:
                rows[idx][4] = f"khach_hang_{idx}_khong_hop_le"  # invalid email
            else:
                rows[idx][1] = "2026-13-40"  # invalid calendar date
                rows[idx][2] = 7  # second violation on same row
    return rows


# --- DB helpers ---

def prepare_brand_and_stores(admin_actor: dict) -> dict[str, int]:
    """Update PRIMARY brand to Katinat Coffee & Tea House, deactivate legacy TEST stores, ensure 5 F&B stores."""
    with rule_connection() as c:
        c.execute(
            text("UPDATE source_brands SET name = :name, is_active = true WHERE code = 'PRIMARY'"),
            {"name": BRAND_NAME},
        )
        # Deactivate old TEST-only stores so management & selectors highlight the 5 active F&B stores
        c.execute(
            text("UPDATE source_stores SET is_active = false WHERE code NOT IN ('CN_TNP','CN_LD','CN_NH','CN_HBT','CN_DK')")
        )
        existing = {
            r["code"]: r["id"]
            for r in c.execute(select(Store.id, Store.code)).mappings()
        }

    for code, name in TARGET_STORES:
        if code not in existing:
            res = suppliers.create_branch({"code": code, "name": name, "is_active": True}, admin_actor)
            existing[code] = res.get("id") or res.get("store_id") or res["store"]["id"]
            print(f"[BRANCH] Created: {code} - {name}")
        else:
            with rule_connection() as c:
                c.execute(
                    text("UPDATE source_stores SET name = :name, is_active = true WHERE code = :code"),
                    {"name": name, "code": code},
                )
    return existing


def move_non_katinat_business_to_test() -> int:
    with rule_connection() as c:
        res = c.execute(
            update(Dataset)
            .where(
                Dataset.is_deleted.is_(False),
                Dataset.data_classification == "BUSINESS",
                Dataset.name.notin_(KATINAT_DATASET_NAMES),
            )
            .values(data_classification="TEST")
        )
        return res.rowcount or 0


def load_users() -> dict[str, dict]:
    with rule_connection() as c:
        return {
            r["username"]: dict(r)
            for r in c.execute(select(User.id, User.username, User.role)).mappings()
        }


def update_column_dictionary(dataset_id: int, col_meta: dict[str, tuple[str, str]]) -> None:
    """Populate dataset_columns.data_type and description BEFORE running quality checks."""
    with rule_connection() as c:
        for col_name, (dtype, desc) in col_meta.items():
            c.execute(
                update(DatasetColumn)
                .where(DatasetColumn.dataset_id == dataset_id, DatasetColumn.name == col_name)
                .values(data_type=dtype, description=desc)
            )


def seed_all_four_handling_states(dataset_id: int, run_id: int, owner_user: dict, steward_actor: dict) -> None:
    """Populate OPEN, IN_PROGRESS, PENDING_RECHECK, and RESOLVED violations with realistic Vietnamese history."""
    with rule_connection() as c:
        v_ids = list(
            c.execute(
                select(QualityViolation.id)
                .where(QualityViolation.run_id == run_id)
                .order_by(QualityViolation.id)
                .limit(10)
            ).scalars()
        )
    owner_actor = {"user_id": owner_user["id"], "username": owner_user["username"], "role": owner_user["role"]}

    # 1-2: RESOLVED (Owner claims -> marks PENDING_RECHECK -> Steward verifies & closes)
    for vid in v_ids[0:2]:
        h = manual_handling.claim(dataset_id, run_id, vid, owner_actor)
        h = manual_handling.change(
            dataset_id, run_id, vid, "PENDING_RECHECK",
            "Đã đối chiếu chứng từ gốc tại chi nhánh và điều chỉnh lại trên hệ thống POS.",
            h["revision"], owner_actor,
        )
        manual_handling.change(
            dataset_id, run_id, vid, "RESOLVED",
            "Đã kiểm tra biên bản đối chiếu của cửa hàng trưởng, xác nhận dữ liệu hợp lệ và đóng sự cố.",
            h["revision"], steward_actor,
        )

    # 3-4: PENDING_RECHECK (waiting for Steward verification)
    for vid in v_ids[2:4]:
        h = manual_handling.claim(dataset_id, run_id, vid, owner_actor)
        manual_handling.change(
            dataset_id, run_id, vid, "PENDING_RECHECK",
            "Đã chuẩn hóa lại giá trị trong tệp nguồn, đề nghị Data Steward xác minh.",
            h["revision"], owner_actor,
        )

    # 5-6: IN_PROGRESS (Owner is actively investigating)
    for vid in v_ids[4:6]:
        manual_handling.claim(dataset_id, run_id, vid, owner_actor)

    # Remaining violations stay OPEN (Chưa xử lý)


def seed_pending_recheck_only(dataset_id: int, run_id: int, owner_user: dict, count: int = 2) -> None:
    """Leave `count` violations in PENDING_RECHECK on v1 (demonstrates P0.1 banner when v2 passes 100%)."""
    with rule_connection() as c:
        v_ids = list(
            c.execute(
                select(QualityViolation.id)
                .where(QualityViolation.run_id == run_id)
                .order_by(QualityViolation.id)
                .limit(count)
            ).scalars()
        )
    owner_actor = {"user_id": owner_user["id"], "username": owner_user["username"], "role": owner_user["role"]}
    for vid in v_ids:
        h = manual_handling.claim(dataset_id, run_id, vid, owner_actor)
        manual_handling.change(
            dataset_id, run_id, vid, "PENDING_RECHECK",
            "Đã nộp phiên bản v2 khắc phục toàn bộ lỗi, chờ Data Steward xác nhận đóng sự cố bản v1.",
            h["revision"], owner_actor,
        )


def build_dataset_specs(rng: random.Random) -> list[dict]:
    base_date = date(2026, 12, 12)

    return [
        # 1. Kiểm kê tồn kho nguyên vật liệu cuối ngày (Owner: demo_owner)
        {
            "name": KATINAT_DATASET_NAMES[0],
            "description": "Dữ liệu kiểm kê tồn kho nguyên vật liệu pha chế cuối ngày tại các chi nhánh Katinat Coffee & Tea House.",
            "owner": "demo_owner",
            "headers": ["ma_sku", "ten_nguyen_lieu", "don_vi_tinh", "so_luong_ton", "ngay_kiem_ke", "ghi_chu"],
            "columns": {
                "ma_sku": ("text", "Mã SKU nguyên vật liệu pha chế duy nhất trong kỳ kiểm kê"),
                "ten_nguyen_lieu": ("text", "Tên nguyên vật liệu kèm số lô bảo quản"),
                "don_vi_tinh": ("text", "Đơn vị tính kiểm kê chuẩn (kg, lit, hop, chai, goi, tui)"),
                "so_luong_ton": ("decimal", "Số lượng tồn kho thực tế cuối ngày (0 đến 500)"),
                "ngay_kiem_ke": ("date", "Ngày lập phiếu kiểm kê theo định dạng YYYY-MM-DD"),
                "ghi_chu": ("text", "Ghi chú tình trạng bảo quản hoặc đề xuất đặt hàng"),
            },
            "rules": [
                {"name": "Mã SKU không được thiếu", "rule_type": "required", "columns": ["ma_sku"], "config": {}},
                {"name": "Mã SKU không được trùng", "rule_type": "unique", "columns": ["ma_sku"], "config": {}},
                {"name": "Đơn vị tính thuộc danh mục chuẩn", "rule_type": "allowed_values", "columns": ["don_vi_tinh"], "config": {"values": ["kg", "lit", "hop", "chai", "goi", "tui"]}},
                {"name": "Số lượng tồn trong khoảng 0 đến 500", "rule_type": "numeric_range", "columns": ["so_luong_ton"], "config": {"min": "0", "max": "500"}},
                {"name": "Ngày kiểm kê đúng định dạng YYYY-MM-DD", "rule_type": "date_format", "columns": ["ngay_kiem_ke"], "config": {"format": "YYYY-MM-DD"}},
            ],
            "batches": [
                # Batch 1: CN_LD — v1 -> v2 (120 rows, 14 errors -> 0 errors)
                {
                    "name": "Kiểm kê nguyên liệu T12/2026 - CN Lê Duẩn",
                    "store": "CN_LD",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "kiem_ke_cn_ld_t12_v1.csv", "rows": gen_inventory_rows(rng, 120, "LD12", base_date, 14), "run": True},
                        {"filename": "kiem_ke_cn_ld_t12_v2.csv", "rows": gen_inventory_rows(rng, 120, "LD12", base_date, 0), "run": True},
                    ],
                },
                # Batch 2: CN_TNP — v1 active errors (120 rows, 18 errors) + all 4 handling states
                {
                    "name": "Kiểm kê nguyên liệu tuần 50/2026 - CN Tăng Nhơn Phú",
                    "store": "CN_TNP",
                    "period_label": "2026-W50",
                    "seed_handling": "all_4",
                    "versions": [
                        {"filename": "kiem_ke_cn_tnp_w50_v1.csv", "rows": gen_inventory_rows(rng, 120, "TNP50", base_date, 18), "run": True},
                    ],
                },
                # Batch 3: CN_NH — v1 active errors (110 rows, 14 errors) + all 4 handling states
                {
                    "name": "Kiểm kê nguyên liệu cuối tuần - CN Nguyễn Huệ",
                    "store": "CN_NH",
                    "period_label": "2026-W50",
                    "seed_handling": "all_4",
                    "versions": [
                        {"filename": "kiem_ke_cn_nh_w50_v1.csv", "rows": gen_inventory_rows(rng, 110, "NH50", base_date, 14), "run": True},
                    ],
                },
            ],
        },
        # 2. Doanh thu bán hàng theo ca (Owner: demo_owner)
        {
            "name": KATINAT_DATASET_NAMES[1],
            "description": "Bảng kê hóa đơn doanh thu bán hàng theo ca làm việc trích xuất từ hệ thống POS chi nhánh.",
            "owner": "demo_owner",
            "headers": ["ma_giao_dich", "ngay_ban", "ca_lam_viec", "doanh_thu", "phuong_thuc_tt", "email_thu_ngan"],
            "columns": {
                "ma_giao_dich": ("text", "Mã hóa đơn POS duy nhất theo từng giao dịch"),
                "ngay_ban": ("date", "Ngày phát sinh giao dịch bán hàng (YYYY-MM-DD)"),
                "ca_lam_viec": ("text", "Ca bán hàng chuẩn (CA_SANG, CA_CHIEU, CA_TOI)"),
                "doanh_thu": ("decimal", "Tổng tiền thanh toán hóa đơn (VNĐ, từ 10.000 đến 50.000.000)"),
                "phuong_thuc_tt": ("text", "Phương thức thanh toán (TIEN_MAT, CHUYEN_KHOAN, THE_POS, VI_DIEN_TU)"),
                "email_thu_ngan": ("text", "Địa chỉ email nhân viên thu ngân phụ trách ca"),
            },
            "rules": [
                {"name": "Mã giao dịch không được thiếu", "rule_type": "required", "columns": ["ma_giao_dich"], "config": {}},
                {"name": "Mã giao dịch không được trùng", "rule_type": "unique", "columns": ["ma_giao_dich"], "config": {}},
                {"name": "Ngày bán đúng định dạng YYYY-MM-DD", "rule_type": "date_format", "columns": ["ngay_ban"], "config": {"format": "YYYY-MM-DD"}},
                {"name": "Ca làm việc thuộc danh mục chuẩn", "rule_type": "allowed_values", "columns": ["ca_lam_viec"], "config": {"values": SHIFTS}},
                {"name": "Doanh thu nằm trong khoảng hợp lệ", "rule_type": "numeric_range", "columns": ["doanh_thu"], "config": {"min": "10000", "max": "50000000"}},
                {"name": "Email thu ngân đúng định dạng", "rule_type": "pattern", "columns": ["email_thu_ngan"], "config": {"pattern": EMAIL_REGEX, "dialect": "re2-v1"}},
            ],
            "batches": [
                # Batch 4: CN_LD — v1 clean (150 rows, 0 errors)
                {
                    "name": "Doanh thu ca tuần 49/2026 - CN Lê Duẩn",
                    "store": "CN_LD",
                    "period_label": "2026-W49",
                    "versions": [
                        {"filename": "doanh_thu_cn_ld_w49_v1.csv", "rows": gen_sales_rows(rng, 150, "LD49", base_date - timedelta(days=5), 0), "run": True},
                    ],
                },
                # Batch 5: CN_DK — v1 -> v2 (140 rows, 18 errors -> 0 errors) + 2 PENDING_RECHECK on v1 (P0.1 banner!)
                {
                    "name": "Doanh thu ca tuần 49/2026 - CN Đồng Khởi",
                    "store": "CN_DK",
                    "period_label": "2026-W49",
                    "seed_v1_pending": 2,
                    "versions": [
                        {"filename": "doanh_thu_cn_dk_w49_v1.csv", "rows": gen_sales_rows(rng, 140, "DK49", base_date - timedelta(days=5), 18), "run": True},
                        {"filename": "doanh_thu_cn_dk_w49_v2.csv", "rows": gen_sales_rows(rng, 140, "DK49", base_date - timedelta(days=5), 0), "run": True},
                    ],
                },
                # Batch 6: CN_TNP — v1 active errors (150 rows, 22 errors) + all 4 handling states
                {
                    "name": "Doanh thu ca tuần 50/2026 - CN Tăng Nhơn Phú",
                    "store": "CN_TNP",
                    "period_label": "2026-W50",
                    "seed_handling": "all_4",
                    "versions": [
                        {"filename": "doanh_thu_cn_tnp_w50_v1.csv", "rows": gen_sales_rows(rng, 150, "TNP50", base_date, 22), "run": True},
                    ],
                },
                # Batch 7: CN_HBT — v1 active errors (160 rows, 26 errors) + all 4 handling states
                {
                    "name": "Doanh thu ca tuần 50/2026 - CN Hai Bà Trưng",
                    "store": "CN_HBT",
                    "period_label": "2026-W50",
                    "seed_handling": "all_4",
                    "versions": [
                        {"filename": "doanh_thu_cn_hbt_w50_v1.csv", "rows": gen_sales_rows(rng, 160, "HBT50", base_date, 26), "run": True},
                    ],
                },
                # Batch 8: CN_NH — UNCHECKED (120 rows, CSV uploaded, not yet run)
                {
                    "name": "Doanh thu ca tuần 51/2026 - CN Nguyễn Huệ",
                    "store": "CN_NH",
                    "period_label": "2026-W51",
                    "versions": [
                        {"filename": "doanh_thu_cn_nh_w51_v1.csv", "rows": gen_sales_rows(rng, 120, "NH51", base_date, 10), "run": False},
                    ],
                },
            ],
        },
        # 3. Phiếu nhập nguyên liệu chi nhánh (Owner: nguyen_minh_anh)
        {
            "name": KATINAT_DATASET_NAMES[2],
            "description": "Chứng từ nhập kho nguyên vật liệu từ nhà cung cấp đầu mối về từng chi nhánh cửa hàng.",
            "owner": "nguyen_minh_anh",
            "headers": ["ma_phieu", "ma_ncc", "ma_sku", "so_luong_nhap", "don_gia", "ngay_nhap"],
            "columns": {
                "ma_phieu": ("text", "Mã phiếu nhập kho duy nhất"),
                "ma_ncc": ("text", "Mã nhà cung cấp theo chuẩn NCC-XXX"),
                "ma_sku": ("text", "Mã SKU nguyên vật liệu nhập kho"),
                "so_luong_nhap": ("integer", "Số lượng nguyên kiện nhập kho (số nguyên)"),
                "don_gia": ("decimal", "Đơn giá nhập chưa VAT (VNĐ, từ 1.000 đến 10.000.000)"),
                "ngay_nhap": ("date", "Ngày nhận hàng nhập kho (YYYY-MM-DD)"),
            },
            "rules": [
                {"name": "Mã phiếu nhập không được trùng", "rule_type": "unique", "columns": ["ma_phieu"], "config": {}},
                {"name": "Mã nhà cung cấp đúng chuẩn NCC-XXX", "rule_type": "pattern", "columns": ["ma_ncc"], "config": {"pattern": NCC_REGEX, "dialect": "re2-v1"}},
                {"name": "Số lượng nhập phải là số nguyên", "rule_type": "data_type", "columns": ["so_luong_nhap"], "config": {"type": "integer"}},
                {"name": "Đơn giá nhập hợp lệ (1.000–10.000.000)", "rule_type": "numeric_range", "columns": ["don_gia"], "config": {"min": "1000", "max": "10000000"}},
                {"name": "Ngày nhập đúng định dạng YYYY-MM-DD", "rule_type": "date_format", "columns": ["ngay_nhap"], "config": {"format": "YYYY-MM-DD"}},
            ],
            "batches": [
                # Batch 9: CN_DK — v1 low error (110 rows, 3 errors)
                {
                    "name": "Phiếu nhập kho T12/2026 - CN Đồng Khởi",
                    "store": "CN_DK",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "phieu_nhap_cn_dk_t12_v1.csv", "rows": gen_purchase_rows(rng, 110, "DK12", base_date, 3), "run": True},
                    ],
                },
                # Batch 10: CN_TNP — v1 -> v2 (100 rows, 14 errors -> 0 errors)
                {
                    "name": "Phiếu nhập kho tuần 49/2026 - CN Tăng Nhơn Phú",
                    "store": "CN_TNP",
                    "period_label": "2026-W49",
                    "versions": [
                        {"filename": "phieu_nhap_cn_tnp_w49_v1.csv", "rows": gen_purchase_rows(rng, 100, "TNP49", base_date - timedelta(days=4), 14), "run": True},
                        {"filename": "phieu_nhap_cn_tnp_w49_v2.csv", "rows": gen_purchase_rows(rng, 100, "TNP49", base_date - timedelta(days=4), 0), "run": True},
                    ],
                },
                # Batch 11: CN_NH — v1 active errors (120 rows, 16 errors)
                {
                    "name": "Phiếu nhập nguyên liệu T12/2026 - CN Nguyễn Huệ",
                    "store": "CN_NH",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "phieu_nhap_cn_nh_t12_v1.csv", "rows": gen_purchase_rows(rng, 120, "NH12", base_date, 16), "run": True},
                    ],
                },
            ],
        },
        # 4. Danh mục món ăn & đồ uống (Owner: tran_hoang_nam)
        {
            "name": KATINAT_DATASET_NAMES[3],
            "description": "Danh mục món ăn, đồ uống và giá bán niêm yết đồng bộ lên máy POS các chi nhánh.",
            "owner": "tran_hoang_nam",
            "headers": ["ma_mon", "ten_mon", "nhom_mon", "gia_ban", "trang_thai"],
            "columns": {
                "ma_mon": ("text", "Mã định danh món ăn / đồ uống trên POS"),
                "ten_mon": ("text", "Tên món hiển thị trên thực đơn và hóa đơn"),
                "nhom_mon": ("text", "Nhóm món chuẩn (CA_PHE, TRA_SUA, TRA_TRAI_CAY, BANH_NGOT, TOPPING)"),
                "gia_ban": ("integer", "Giá bán niêm yết (VNĐ, số nguyên từ 10.000 đến 500.000)"),
                "trang_thai": ("text", "Trạng thái phục vụ (DANG_BAN, TAM_NGUNG, THEO_MUA)"),
            },
            "rules": [
                {"name": "Mã món không được trùng", "rule_type": "unique", "columns": ["ma_mon"], "config": {}},
                {"name": "Tên món không được để trống", "rule_type": "required", "columns": ["ten_mon"], "config": {}},
                {"name": "Nhóm món thuộc danh mục chuẩn", "rule_type": "allowed_values", "columns": ["nhom_mon"], "config": {"values": ["CA_PHE", "TRA_SUA", "TRA_TRAI_CAY", "BANH_NGOT", "TOPPING"]}},
                {"name": "Giá bán phải là số nguyên", "rule_type": "data_type", "columns": ["gia_ban"], "config": {"type": "integer"}},
                {"name": "Giá bán nằm trong khung niêm yết", "rule_type": "numeric_range", "columns": ["gia_ban"], "config": {"min": "10000", "max": "500000"}},
            ],
            "batches": [
                # Batch 12: CN_LD — v1 almost clean (100 rows, 2 errors)
                {
                    "name": "Thực đơn mùa lễ hội T12/2026 - CN Lê Duẩn",
                    "store": "CN_LD",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "thuc_don_cn_ld_t12_v1.csv", "rows": gen_menu_rows(rng, 100, "LD", 2), "run": True},
                    ],
                },
                # Batch 13: CN_HBT — v1 active errors (100 rows, 14 errors)
                {
                    "name": "Rà soát giá bán thực đơn - CN Hai Bà Trưng",
                    "store": "CN_HBT",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "thuc_don_cn_hbt_t12_v1.csv", "rows": gen_menu_rows(rng, 100, "HBT", 14), "run": True},
                    ],
                },
                # Batch 14: CN_TNP — NO_FILE (chưa nộp CSV)
                {
                    "name": "Cập nhật thực đơn Q1/2027 - CN Tăng Nhơn Phú",
                    "store": "CN_TNP",
                    "period_label": "2027-Q1",
                    "versions": [],
                },
            ],
        },
        # 5. Phản hồi chất lượng khách hàng (Owner: le_thu_ha)
        {
            "name": KATINAT_DATASET_NAMES[4],
            "description": "Dữ liệu khảo sát mức độ hài lòng của khách hàng sau khi trải nghiệm đồ uống và dịch vụ tại chi nhánh.",
            "owner": "le_thu_ha",
            "headers": ["ma_phan_hoi", "ngay_danh_gia", "diem_hai_long", "kenh_mua", "email_khach"],
            "columns": {
                "ma_phan_hoi": ("text", "Mã lượt phản hồi chất lượng dịch vụ duy nhất"),
                "ngay_danh_gia": ("date", "Ngày khách hàng gửi đánh giá (YYYY-MM-DD)"),
                "diem_hai_long": ("integer", "Điểm hài lòng thang từ 1 đến 5"),
                "kenh_mua": ("text", "Kênh đặt hàng (TAI_QUAN, MANG_DI, GRABFOOD, SHOPEEFOOD, APP_KATINAT)"),
                "email_khach": ("text", "Email khách hàng tham gia khảo sát (dữ liệu giả lập)"),
            },
            "rules": [
                {"name": "Mã phản hồi không được trùng", "rule_type": "unique", "columns": ["ma_phan_hoi"], "config": {}},
                {"name": "Ngày đánh giá đúng định dạng YYYY-MM-DD", "rule_type": "date_format", "columns": ["ngay_danh_gia"], "config": {"format": "YYYY-MM-DD"}},
                {"name": "Điểm hài lòng từ 1 đến 5", "rule_type": "numeric_range", "columns": ["diem_hai_long"], "config": {"min": "1", "max": "5"}},
                {"name": "Kênh mua thuộc danh mục chuẩn", "rule_type": "allowed_values", "columns": ["kenh_mua"], "config": {"values": CHANNELS}},
                {"name": "Email khách hàng đúng định dạng", "rule_type": "pattern", "columns": ["email_khach"], "config": {"pattern": EMAIL_REGEX, "dialect": "re2-v1"}},
            ],
            "batches": [
                # Batch 15: CN_DK — v1 low error (120 rows, 4 errors)
                {
                    "name": "Phản hồi khách hàng T12/2026 - CN Đồng Khởi",
                    "store": "CN_DK",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "phan_hoi_cn_dk_t12_v1.csv", "rows": gen_feedback_rows(rng, 120, "DK12", base_date, 4), "run": True},
                    ],
                },
                # Batch 16: CN_NH — v1 active errors (130 rows, 12 errors)
                {
                    "name": "Khảo sát trải nghiệm T12/2026 - CN Nguyễn Huệ",
                    "store": "CN_NH",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "phan_hoi_cn_nh_t12_v1.csv", "rows": gen_feedback_rows(rng, 130, "NH12", base_date, 12), "run": True},
                    ],
                },
                # Batch 17: CN_HBT — v1 active errors (120 rows, 18 errors)
                {
                    "name": "Đánh giá khách hàng T12/2026 - CN Hai Bà Trưng",
                    "store": "CN_HBT",
                    "period_label": "2026-12",
                    "versions": [
                        {"filename": "phan_hoi_cn_hbt_t12_v1.csv", "rows": gen_feedback_rows(rng, 120, "HBT12", base_date, 18), "run": True},
                    ],
                },
                # Batch 18: CN_LD — UNCHECKED (100 rows, CSV uploaded, not yet run)
                {
                    "name": "Khảo sát chất lượng tuần 50/2026 - CN Lê Duẩn",
                    "store": "CN_LD",
                    "period_label": "2026-W50",
                    "versions": [
                        {"filename": "phan_hoi_cn_ld_w50_v1.csv", "rows": gen_feedback_rows(rng, 100, "LD50", base_date, 2), "run": False},
                    ],
                },
            ],
        },
    ]


def dataset_exists(name: str) -> int | None:
    with rule_connection() as c:
        row = c.execute(select(Dataset.id).where(Dataset.name == name, Dataset.is_deleted.is_(False))).first()
        return row[0] if row else None


def seed_dataset(spec: dict, stores: dict[str, int], users: dict[str, dict], steward_actor: dict) -> None:
    existing_id = dataset_exists(spec["name"])
    if existing_id:
        with rule_connection() as c:
            c.execute(update(Dataset).where(Dataset.id == existing_id).values(data_classification="BUSINESS"))
        print(f"[SKIP] Dataset already exists: {spec['name']} (id={existing_id})")
        return

    owner_user = users[spec["owner"]]
    ds = dataset_metadata.create_dataset(
        {
            "name": spec["name"],
            "description": spec["description"],
            "owner_user_id": owner_user["id"],
            "data_classification": "BUSINESS",
        }
    )
    ds_id = ds["id"]
    print(f"[DATASET] Created #{ds_id}: {spec['name']} (Owner: {spec['owner']})")

    # Create first batch + first version so dataset_columns are registered
    first_b = spec["batches"][0]
    b0 = data_batches.create_batch(
        ds_id,
        {
            "name": first_b["name"],
            "store_id": stores[first_b["store"]],
            "period_label": first_b["period_label"],
            "copy_template_rules": False,
        },
        steward_actor,
    )
    v0_spec = first_b["versions"][0]
    v0 = dataset_import.import_version(
        ds_id,
        csv_reader.parse_csv(to_csv_bytes(spec["headers"], v0_spec["rows"])),
        v0_spec["filename"],
        batch_id=b0["id"],
        actor=steward_actor,
    )

    # Populate Data Dictionary descriptions & data types BEFORE executing any quality run
    update_column_dictionary(ds_id, spec["columns"])

    # Create template rules on dataset & on first batch
    for rule in spec["rules"]:
        quality_rules.create_rule(ds_id, rule, batch_id=None)
        quality_rules.create_rule(ds_id, rule, batch_id=b0["id"])

    b0_runs = []
    if v0_spec.get("run", True):
        b0_runs.append(quality_execution.execute_run(ds_id, v0["version_id"]))

    if first_b.get("seed_v1_pending") and b0_runs:
        seed_pending_recheck_only(ds_id, b0_runs[0]["run_id"], owner_user, first_b["seed_v1_pending"])

    for extra_v in first_b["versions"][1:]:
        v = dataset_import.import_version(
            ds_id,
            csv_reader.parse_csv(to_csv_bytes(spec["headers"], extra_v["rows"])),
            extra_v["filename"],
            batch_id=b0["id"],
            actor=steward_actor,
        )
        if extra_v.get("run", True):
            b0_runs.append(quality_execution.execute_run(ds_id, v["version_id"]))

    if first_b.get("seed_handling") == "all_4" and b0_runs:
        seed_all_four_handling_states(ds_id, b0_runs[-1]["run_id"], owner_user, steward_actor)

    # Create remaining batches (copy_template_rules=True)
    for b_spec in spec["batches"][1:]:
        batch = data_batches.create_batch(
            ds_id,
            {
                "name": b_spec["name"],
                "store_id": stores[b_spec["store"]],
                "period_label": b_spec["period_label"],
                "copy_template_rules": True,
            },
            steward_actor,
        )
        runs = []
        for idx, ver in enumerate(b_spec["versions"]):
            v = dataset_import.import_version(
                ds_id,
                csv_reader.parse_csv(to_csv_bytes(spec["headers"], ver["rows"])),
                ver["filename"],
                batch_id=batch["id"],
                actor=steward_actor,
            )
            if ver.get("run", True):
                runs.append(quality_execution.execute_run(ds_id, v["version_id"]))
            if idx == 0 and b_spec.get("seed_v1_pending") and runs:
                seed_pending_recheck_only(ds_id, runs[0]["run_id"], owner_user, b_spec["seed_v1_pending"])
        if b_spec.get("seed_handling") == "all_4" and runs:
            seed_all_four_handling_states(ds_id, runs[-1]["run_id"], owner_user, steward_actor)


def print_dashboard_report() -> None:
    dash = batch_dashboard.dashboard(data_scope="BUSINESS")
    total_rows = dash["total_rows"]
    err_rows = dash["violated_rows_count"]
    total_viols = dash["total_violations_count"]
    pass_rate = ((total_rows - err_rows) * 100.0 / total_rows) if total_rows else 0.0
    viol_rate = (err_rows * 100.0 / total_rows) if total_rows else 0.0

    print("\n================ DASHBOARD BUSINESS SUMMARY ================")
    print(f"Total batches       : {len(dash['items'])} (assessed: {dash['assessed_batches']}, stale: {dash['recheck_batches']})")
    print(f"Assessed rows       : {total_rows}")
    print(f"Violated rows       : {err_rows} ({viol_rate:.2f}%)")
    print(f"Total violations    : {total_viols}")
    print(f"Overall pass rate   : {pass_rate:.2f}%")

    status_counts: dict[str, int] = {}
    branch_stats: dict[str, dict[str, int]] = {}
    for item in dash["items"]:
        st = item["status"]
        status_counts[st] = status_counts.get(st, 0) + 1
        sup = item.get("supplier") or {}
        b_label = f"{sup.get('store_code', 'N/A')} - {sup.get('store_name', 'Chưa gắn')}"
        bs = branch_stats.setdefault(b_label, {"batches": 0, "assessed": 0, "rows": 0, "err_rows": 0, "viols": 0})
        bs["batches"] += 1
        if item["eligible_for_kpi"] and item["run"]:
            bs["assessed"] += 1
            bs["rows"] += item["run"]["total_rows"]
            bs["err_rows"] += item["run"]["error_row_count"]
            bs["viols"] += item["run"]["violation_count"]

    print(f"Batch statuses      : {status_counts}")
    print("\nPer-branch quality breakdown:")
    for b_label, bs in sorted(branch_stats.items()):
        pr = ((bs["rows"] - bs["err_rows"]) * 100.0 / bs["rows"]) if bs["rows"] else 0.0
        er = (bs["err_rows"] * 100.0 / bs["rows"]) if bs["rows"] else 0.0
        print(f"  - {b_label}: {bs['batches']} đợt ({bs['assessed']} đã kiểm), {bs['rows']} dòng, {bs['err_rows']} dòng lỗi ({er:.2f}%), {bs['viols']} lượt, đạt chuẩn {pr:.2f}%")
    print("============================================================\n")


def main() -> None:
    users = load_users()
    admin_u = users["admin"]
    steward_u = users["demo_steward"]
    admin_actor = {"user_id": admin_u["id"], "username": admin_u["username"], "role": admin_u["role"]}
    steward_actor = {"user_id": steward_u["id"], "username": steward_u["username"], "role": steward_u["role"]}

    moved = move_non_katinat_business_to_test()
    print(f"[CLEANUP] Moved {moved} legacy BUSINESS datasets to TEST.")

    stores = prepare_brand_and_stores(admin_actor)
    rng = random.Random(20261213)
    specs = build_dataset_specs(rng)
    for spec in specs:
        seed_dataset(spec, stores, users, steward_actor)

    print_dashboard_report()


if __name__ == "__main__":
    main()
