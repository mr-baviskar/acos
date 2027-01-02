import os
import sys
from sqlalchemy import create_engine, text


def main():
    database_url = os.environ.get("DATABASE_URL", "")
    if not database_url:
        print("Skipped: DATABASE_URL is not configured.")
        return
    engine = create_engine(database_url)
    with engine.connect() as conn:
        conn.execute(text("ALTER TABLE arv_functions ADD COLUMN IF NOT EXISTS code TEXT;"))
        conn.commit()
    print("Migration completed: added code column to arv_functions.")

if __name__ == "__main__":
    main()
