update public.catalog_items c set title=n.title
from (values ('studio:F-32','Baubles'),('studio:F-34','Stocking'),('studio:F-04','Cream Bagel')) n(id,title)
where c.stable_id=n.id and c.revision_id=(select value from app_config where key='app_major_update_content_revision');
