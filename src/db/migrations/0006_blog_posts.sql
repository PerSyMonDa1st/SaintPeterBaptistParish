CREATE TABLE IF NOT EXISTS blog_posts (
  id UUID PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(32) NOT NULL CHECK (category IN ('HOMILY', 'PARISH_NEWS', 'FORMATION', 'MINISTRY_STORY', 'ANNOUNCEMENT')),
  excerpt TEXT NOT NULL,
  content TEXT NOT NULL,
  cover_image VARCHAR(255),
  author_name VARCHAR(120) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  published_at TIMESTAMPTZ,
  author_id UUID REFERENCES staff_users(id),
  origin_node node_origin NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_status_published
  ON blog_posts (status, published_at DESC);
