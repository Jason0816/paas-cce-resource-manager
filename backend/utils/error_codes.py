"""统一错误码定义

编码规则: 4位数字
  1xxx — 资源不存在 / 参数校验
  2xxx — 同步 / 外部服务错误
  3xxx — 导入导出 / 文件处理
  4xxx — 业务逻辑错误
  5xxx — 服务器内部错误
  9xxx — 通用错误
"""

from typing import NamedTuple


class ErrorCode(NamedTuple):
    code: int
    default_message: str


# ── 资源不存在 / 参数校验 (1xxx) ──
ERR_NOT_FOUND          = ErrorCode(1001, "资源不存在")
ERR_DUPLICATE          = ErrorCode(1002, "数据重复")
ERR_VALIDATION         = ErrorCode(1003, "参数校验失败")
ERR_BAD_REQUEST        = ErrorCode(1004, "请求参数错误")

# ── 同步 / 外部服务 (2xxx) ──
ERR_AKSK_NOT_CONFIGURED = ErrorCode(2001, "华为云AK/SK未配置")
ERR_SYNC_NO_REGIONS     = ErrorCode(2002, "没有可同步的区域")
ERR_SYNC_FAILED         = ErrorCode(2003, "同步失败")
ERR_REGION_NOT_FOUND    = ErrorCode(2004, "区域不存在")

# ── 导入导出 (3xxx) ──
ERR_IMPORT_FAILED       = ErrorCode(3001, "导入失败")
ERR_EXPORT_FAILED       = ErrorCode(3002, "导出失败")
ERR_FILE_FORMAT         = ErrorCode(3003, "文件格式错误")

# ── 业务逻辑 (4xxx) ──
ERR_ALLOCATION_FAILED   = ErrorCode(4001, "分配失败")
ERR_GAP_CALCULATION     = ErrorCode(4002, "Gap计算失败")
ERR_CASCADE_DELETE      = ErrorCode(4003, "存在关联数据，无法删除")
ERR_SPEC_REFERENCED     = ErrorCode(4004, "规格被引用，无法删除")

# ── 服务器内部 (5xxx) ──
ERR_INTERNAL            = ErrorCode(5001, "服务器内部错误")
ERR_DATABASE            = ErrorCode(5002, "数据库操作失败")

# ── 通用 (9xxx) ──
ERR_UNKNOWN             = ErrorCode(9999, "未知错误")


# 异常码查找表
_CODE_MAP: dict[int, ErrorCode] = {
    v.code: v for v in vars().values() if isinstance(v, ErrorCode)
}


def get_error(code: int) -> ErrorCode:
    """根据错误码获取 ErrorCode 对象，未找到返回 ERR_UNKNOWN"""
    return _CODE_MAP.get(code, ERR_UNKNOWN)
