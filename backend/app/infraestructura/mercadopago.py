import httpx
from fastapi import HTTPException

from backend.app.core.config import settings


async def consultar_api(method, path, **kwargs):
    headers = {"Authorization": f"Bearer {settings.MP_ACCESS_TOKEN}", **kwargs.pop("headers", {})}
    try:
        async with httpx.AsyncClient(base_url="https://api.mercadopago.com", timeout=10) as cliente:
            res = await cliente.request(method, path, headers=headers, **kwargs)
            res.raise_for_status()
            data = res.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(502, "Mercado Pago no confirmó la operación. Vuelva a consultar antes de repetirla.") from exc
    if not isinstance(data, dict):
        raise HTTPException(502, "Respuesta inesperada de Mercado Pago.")
    return data
