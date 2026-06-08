"""测试配置：使用SQLite内存数据库，隔离生产数据"""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import database

_test_engine = create_engine("sqlite://", echo=False, connect_args={"check_same_thread": False})
database.engine = _test_engine
database.SessionLocal = sessionmaker(bind=_test_engine, autocommit=False, autoflush=False)

from database import Base
Base.metadata.create_all(bind=_test_engine)
