from fastapi import APIRouter, Depends

from app.api import (
    auth,
    comparisons,
    competitors,
    dashboard,
    health,
    imports_competitors,
    imports_erp,
    jobs,
    products,
    settings,
    woo,
)
from app.core.deps import get_current_user, require_editor

api_router = APIRouter()

# Public
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])

# Authenticated
_auth = [Depends(get_current_user)]
_write = [Depends(require_editor)]

api_router.include_router(dashboard.router, tags=["dashboard"], dependencies=_auth)
api_router.include_router(
    jobs.router, prefix="/jobs", tags=["jobs"], dependencies=_auth
)
api_router.include_router(
    products.router, prefix="/products", tags=["products"], dependencies=_auth
)
api_router.include_router(
    comparisons.router, prefix="/comparisons", tags=["comparisons"], dependencies=_auth
)
api_router.include_router(
    competitors.router, prefix="/competitors", tags=["competitors"], dependencies=_auth
)
api_router.include_router(
    woo.router, prefix="/woocommerce", tags=["woocommerce"], dependencies=_auth
)
api_router.include_router(
    settings.router, prefix="/settings", tags=["settings"], dependencies=_auth
)

# Imports = édition uniquement
api_router.include_router(
    imports_erp.router, prefix="/imports/erp", tags=["imports"], dependencies=_write
)
api_router.include_router(
    imports_competitors.router,
    prefix="/imports/competitors",
    tags=["imports"],
    dependencies=_write,
)
