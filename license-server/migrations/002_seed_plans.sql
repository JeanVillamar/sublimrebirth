-- Plans are data, not code: prices live outside this service. Edit via admin CLI/SQL.
INSERT INTO plans(code, name, max_devices, features_json) VALUES
  ('individual', 'Individual', 1, '{"panel":true}'),
  ('workshop',   'Taller',     3, '{"panel":true}');
