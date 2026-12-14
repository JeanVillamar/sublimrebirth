# Order capacity and batches

Branch: feat/label-customization-testing. Delivery: local prototype and tests. Runner: npm test and Illustrator.

## Specs

- S1: “que el panel me diga cuantos uniformes caben antes de generar”
- S2: “y me permita dividir el pedido en lotes”
- S3: “y luego probamos con 10 y 30 uniformes”

## Tasks

- T1 · S1–S2 · Inline: calculate batches and expose the selected batch through the existing order workflow.
- T2 · S3 · Verify the example with 10 and 30 uniforms.

## Log

- L1: “ok, hagamos la 0.9.4 entonces, que el panel me diga cuantos uniformes caben antes de generar y me permita dividir el pedido en lotes, y luego probamos con 10 y 30 uniformes”

- Verified: 231 automated tests and Windows installer self-test. Illustrator 30.1 generated three orders of 10 (70 pieces in 8 artboards) and three orders of 30 (210 pieces in two files of 15, 12 artboards each). Median generation: 46.515 s and 140.529 s. Synthetic vector art, size XS, 1350 × 1800 mm, 10 mm margin, 8 mm spacing, material mode, labels disabled. Timing excludes review and saving.
