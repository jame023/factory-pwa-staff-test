create unique index if not exists item_names_normalized_name_key on public.item_names using btree(lower(btrim(item_name)));
