DO $$ BEGIN
  RAISE EXCEPTION 'Rollback 257 destrutivo bloqueado. Use reversao de aplicacao com preservacao de dados.';
END $$;
