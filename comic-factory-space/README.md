---
title: Kissa Comic Factory SDXL Renderer
sdk: gradio
sdk_version: 5.49.1
app_file: app.py
python_version: "3.11"
license: apache-2.0
---

Private ZeroGPU renderer for the Apache-licensed AI Comic Factory workflow in Kissa.
It runs the original SDXL base model with the upstream rendering settings and
adds an IP-Adapter for Kissa's consented character references. Kissa supplies
the approved, transcript-grounded panel and handles all lettering and layout.
