\timing on
CREATE TABLE metric_sample (
  ts    timestamptz NOT NULL,
  value double precision NOT NULL
);
INSERT INTO metric_sample (ts, value)
SELECT timestamptz '2026-11-01 00:00:00+07' + (g.i * interval '5 minutes'),
       (5000 + (g.i * 7919) % 10000)::float8
FROM generate_series(0, 8639) AS g(i);
CREATE INDEX metric_sample_value_idx ON metric_sample (value);

-- Method A: percentile_disc (นิยาม "ค่าสูงสุดที่เหลือหลังตัด 5%")
SELECT percentile_disc(0.95) WITHIN GROUP (ORDER BY value) AS p95_disc
FROM metric_sample;

-- เตรียมจำนวนแถวและจำนวนที่ต้องตัด (OFFSET ต้องเป็นค่าคงที่/ตัวแปร ไม่ใช่ expression ของคอลัมน์)
SELECT count(*)::int AS n, floor(0.05 * count(*))::int AS drop_n
FROM metric_sample \gset
SELECT :n AS n, :drop_n AS drop_n, (:n - :drop_n) AS kept;
SELECT (:n - :drop_n - 1) AS offset \gset
SELECT :offset AS offset_zero_based;

-- Method B: offset = n - drop - 1 (0-based)
SELECT value AS p95_offset
FROM metric_sample
ORDER BY value
OFFSET :offset ROWS
FETCH NEXT 1 ROW ONLY;

-- Method C: row_number ตัด 5% สูงสุด แล้วหาค่าสูงสุดที่เหลือ
WITH c AS (SELECT count(*)::int AS n FROM metric_sample),
     k AS (SELECT floor(0.05 * n)::int AS drop_n FROM c)
SELECT s.value AS p95_drop_top5
FROM (
  SELECT value, row_number() OVER (ORDER BY value) AS rn
  FROM metric_sample
) s, c, k
WHERE s.rn = c.n - k.drop_n;

-- ตรวจจำนวนแถวและช่วงเวลา
SELECT count(*) AS rows, min(ts) AS first_ts, max(ts) AS last_ts FROM metric_sample;

-- วัดเวลา query 95th บนข้อมูล 8,640 แถว
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY ON)
SELECT percentile_disc(0.95) WITHIN GROUP (ORDER BY value) FROM metric_sample;
