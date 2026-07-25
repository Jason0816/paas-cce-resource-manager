"""全局搜索服务"""

import logging
from sqlalchemy.orm import Session
from models.business import Business
from models.spec import Spec
from models.cluster import Cluster
from models.region import Region
from schemas.search import SearchItem, SearchGroup

logger = logging.getLogger(__name__)


def global_search(db: Session, keyword: str) -> list[SearchGroup]:
    logger.info("global_search: keyword=%s", keyword)
    pattern = f"%{keyword}%"
    groups: list[SearchGroup] = []

    businesses = db.query(Business).filter(
        Business.name.ilike(pattern),
        Business.is_deleted == False,
    ).all()
    if businesses:
        groups.append(SearchGroup(
            type="business",
            label="业务",
            items=[SearchItem(id=b.id, name=b.name, route=f"/businesses/{b.id}") for b in businesses],
        ))

    specs = db.query(Spec).filter(Spec.name.ilike(pattern)).all()
    if specs:
        groups.append(SearchGroup(
            type="spec",
            label="规格",
            items=[SearchItem(id=s.id, name=s.name, route=f"/specs") for s in specs],
        ))

    clusters = db.query(Cluster).filter(Cluster.name.ilike(pattern), Cluster.is_deleted == False).all()
    if clusters:
        groups.append(SearchGroup(
            type="cluster",
            label="集群",
            items=[SearchItem(id=c.id, name=c.name, route=f"/resources") for c in clusters],
        ))

    regions = db.query(Region).filter(Region.name.ilike(pattern)).all()
    if regions:
        groups.append(SearchGroup(
            type="region",
            label="区域",
            items=[SearchItem(id=r.id, name=r.name, route=f"/resources") for r in regions],
        ))

    return groups
