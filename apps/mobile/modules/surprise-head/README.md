# Surprise still-photo head cutout

This local Expo module is loaded only after a Surprise still capture. It does
not run in Splash, Home or a live camera preview. Inference and pixel masking
run on one cancellable native worker. Neither original photos nor landmarks
are sent to a model service. Models are released after each still operation.
The intermediate PNG is converted through the existing image-manipulator to a
512px-long-edge alpha WebP at quality .9; the shared Surprise draft/outbox owns that
file afterwards. Room photos and Plushie JPEGs are unchanged.

The shipped model sources, exact bytes and hashes are in `model-sources.json`.
The same files are packaged in the iOS CocoaPods resource bundle and Android
assets. `ios/Models` is inside the pod root deliberately: CocoaPods does not
reliably collect a `../models` glob. New development/production native builds
are required on both platforms; Metro reload cannot install this module.

MediaPipe Tasks Vision is pinned to 0.10.29 on Android for 16 KB page
compatibility and 0.10.21 on iOS. The Android
transitive `auto-value` annotation processor is excluded from runtime; generated
value classes and annotations remain. This fixes the published POM's R8
`javax.lang.model` dependency without disabling R8 or changing other modules.
See https://github.com/google-ai-edge/mediapipe/issues/5919.

The module exports narrow R8 consumer rules for MediaPipe's generated
protobuf-lite fields and the protobuf `Any` fields used to pack task options.
It also preserves the packet bridge and exception symbols looked up by
the Tasks Vision JNI library. Verify a
successful cutout in a minified Release build, since a Debug build cannot catch
renamed fields. See https://github.com/google-ai-edge/mediapipe/issues/5514.

Android's segmenter initializes a GL postprocessor even when inference uses the
CPU. The macOS-hosted Pixel 7 emulator exposed GLES 3.0 in host mode and failed
shader initialization. The same minified app passed cutout using SwiftShader
with GLES 3.1 at reduced display resolution. Physical camera quality and the
supported range of Android graphics drivers still need device testing.

Sources and limitations:

- https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter
- https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker
- https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE

Face landmarks from the full selfie define a padded head crop for segmentation.
Pixels inside the face oval keep their original color and full opacity.
Outside the oval, forehead skin joins the hair mask, ear skin is admitted
locally, and beard and near-face strands may extend past the chin. The mask
tapers toward the shoulder and drops fragments disconnected from the face.
Both platforms use the same model files and these same geometric rules.

For turned faces, a roll-invariant nose offset along the cheek baseline blends
in the model's **face** class outside the projected oval. This retains visible
nose/lips/beard without admitting body-skin at the neck. The offset is a geometric
proxy, not a calibrated head angle. Frontal inputs within the original envelope
keep the existing matte and crop. Strong turns receive extra crop space only
behind the head, so a narrow projected face does not clip the hair. Component
cleanup starts in the opaque face interior instead of the protruding nose.
No extra model, live inference, service call or startup work is added.
One clear face is required. Unusual hair, beards, occlusions and difficult
light may need Retake. Preview must precede confirmation.
