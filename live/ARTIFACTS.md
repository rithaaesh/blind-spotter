# Approved and integrated detector/runtime artifacts

This file lists the exact official artifacts needed for a future real detector integration. Nothing in this repository downloads or installs these artifacts.

The user approved the official YOLOv8n weights and the Ultralytics/ONNX/PyPI and Microsoft ONNX Runtime Web artifacts. The project-local runtime and ONNX model are now integrated. They remain an unvalidated demo; real phone, road, detection, speed, direction, and safety validation are not claimed.

## Detector source and pretrained weights

### Ultralytics YOLOv8n pretrained COCO weights

- Official source repository: https://github.com/ultralytics/ultralytics
- Official pretrained asset:
  https://github.com/ultralytics/assets/releases/download/v8.3.0/yolov8n.pt
- Official release metadata:
  https://api.github.com/repos/ultralytics/assets/releases/tags/v8.3.0
- Official asset size shown by release metadata: 6,549,796 bytes
- Source license: AGPL-3.0
- License text:
  https://raw.githubusercontent.com/ultralytics/ultralytics/main/LICENSE

The repository currently has no downloaded `yolov8n.pt`. The SHA-256 hash is not measured here.

### ONNX export

The browser integration expects an exported YOLOv8n ONNX model at:

```text
/models/yolov8n.onnx
```

No official pre-exported YOLOv8n ONNX artifact was located in the official Ultralytics assets release metadata. The approved path used the official Ultralytics source and exported the official `yolov8n.pt` artifact to ONNX.

The exact export command used was:

```powershell
& .\.venv\Scripts\python.exe -c "from ultralytics import YOLO; YOLO(r'live\models\yolov8n.pt').export(format='onnx', imgsz=640, opset=12, simplify=True, nms=False, dynamic=False)"
```

The export used:

- Ultralytics `8.4.256`
- ONNX `1.24.0`
- ONNX Runtime `1.32.0`
- ONNX Slim `0.1.101`
- Input shape: `[1,3,640,640]`
- Output shape: `[1,84,8400]`
- Opset: 12
- Dynamic: false
- NMS: false
- Simplify: true

Recorded local artifact hashes:

- `yolov8n.pt` SHA-256:
  `F59B3D833E2FF32E194B5BB8E08D211DC7C5BDF144B90D2C8412C47CCFC83B36`
- `yolov8n.onnx` SHA-256:
  `D480272180906EC0EBF56C54932D6784EEAEA42282C0374A0ED03CD918EEC62A`
- `ort.min.js` SHA-256:
  `CB76ED9827DD1F2C96FCF902F04AA5A8EB0958B7C6BF8A244B362D06E9104797`

The model hash is a local verification value, not a measured detection result.

After approval, record:

- Ultralytics package version
- YOLOv8n weight source URL
- Export command
- ONNX model SHA-256
- ONNX input name
- ONNX output name
- Output shape
- Runtime version

The current adapter expects a YOLOv8n-style output with 84 channels:

```text
cx, cy, width, height, 80 COCO class scores
```

The adapter accepts `[1,84,N]` or `[1,N,84]` tensor layouts.

## Browser runtime

### ONNX Runtime Web 1.31.1

- Official registry package:
  https://registry.npmjs.org/onnxruntime-web
- Exact official package tarball:
  https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz
- Official source repository:
  https://github.com/microsoft/onnxruntime
- License: MIT
- License text:
  https://raw.githubusercontent.com/microsoft/onnxruntime/main/LICENSE
- Browser entry in the package:
  `dist/ort.min.js`
- Browser WASM assets in the package:
  `dist/ort-wasm-simd-threaded.jsep.*`
  `dist/ort-wasm-simd-threaded.*`

The exact package integrity in the official registry metadata is:

```text
sha512-5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw==
```

This integrity value is recorded for approval. It is not a local verification result.

## Integrated local paths

The live page loads only same-origin local artifacts:

```text
/live/vendor/onnxruntime/ort.min.js
/live/models/yolov8n.onnx
```

The runtime's WASM files must be served from the same origin and located where `ort.min.js` expects them. The project does not contain these files.

Do not use a CDN. The current UI has no CDN script or model URL.

## Approval checklist

Before downloading or installing anything:

1. Approve the Ultralytics AGPL-3.0 source and model licensing.
2. Approve the exact YOLOv8n weight URL and export process.
3. Approve ONNX Runtime Web 1.31.1 and its MIT license.
4. Approve the exact runtime/model hosting location.
5. Record SHA-256 hashes and runtime version.
6. Verify the browser bundle and WASM files from the approved official package.
7. Place approved files only on a trusted HTTPS origin.
8. Test the real detector with labeled local footage before claiming detection accuracy.

No artifact is downloaded or installed by this repository.

## Exact package/version record

The following exact official package versions are proposed for user approval:

| Purpose | Package/version | Official source | License |
| --- | --- | --- | --- |
| YOLOv8 export | `ultralytics==8.4.256` | https://pypi.org/project/ultralytics/8.4.256/ and https://github.com/ultralytics/ultralytics | AGPL-3.0 |
| ONNX graph/export dependency | `onnx==1.24.0` | https://pypi.org/project/onnx/1.24.0/ and https://github.com/onnx/onnx | Apache-2.0 |
| Python ONNX validation/runtime dependency | `onnxruntime==1.32.0` | https://pypi.org/project/onnxruntime/1.32.0/ and https://github.com/microsoft/onnxruntime | MIT |
| ONNX simplifier | `onnxslim==0.1.101` | https://pypi.org/project/onnxslim/0.1.101/ and https://github.com/inisis/OnnxSlim | MIT |
| Browser runtime | `onnxruntime-web==1.31.1` | https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz and https://github.com/microsoft/onnxruntime | MIT |

The exact project-local Python dependency set is recorded by `.venv\Scripts\python.exe -m pip freeze`. `pip check` reported no broken requirements.

The exact local Python environment versions were:

```text
anyio==4.16.0
certifi==2026.11.20
charset-normalizer==3.5.3
colorama==0.4.6
filelock==4.7.0
flatbuffers==26.12.11
fsspec==2026.9.0
h11==0.16.0
httpcore2==2.18.2
httpx2==2.18.2
idna==3.22
Jinja2==3.1.6
MarkupSafe==3.0.4
ml_dtypes==0.7.0
mpmath==1.3.0
networkx==3.7
numpy==2.5.5
nvidia-ml-py==13.620.70
onnx==1.24.0
onnxruntime==1.32.0
onnxslim==0.1.101
opencv-python==5.1.0.95
packaging==26.4
pillow==13.0.0
protobuf==7.37.1
psutil==7.2.2
requests==2.34.2
setuptools==84.2.1
sympy==1.14.0
torch==2.16.0
torchvision==0.29.2
truststore==0.10.5
typing_extensions==4.16.0
ultralytics==8.4.256
ultralytics-platform==0.2.22
ultralytics-thop==2.2.7
urllib3==2.8.1
```

The exact npm dependency set is recorded by `package-lock.json`; `npm ls --depth=0` showed `onnxruntime-web@1.31.1`.

No package is installed by this project.
