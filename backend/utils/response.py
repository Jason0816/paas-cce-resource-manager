"""统一响应封装"""

from typing import Any


def success_response(data: Any = None, message: str = "") -> dict:
    """成功响应"""
    return {"code": 0, "data": data, "message": message}


def error_response(code: int = -1, message: str = "") -> dict:
    """错误响应"""
    return {"code": code, "data": None, "message": message}
