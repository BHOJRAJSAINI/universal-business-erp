-- Posting RPCs are authenticated workflows; anonymous callers must never execute them.
revoke execute on function public.post_finance_journal(uuid) from anon;
revoke execute on function public.post_inventory_document(uuid) from anon;
