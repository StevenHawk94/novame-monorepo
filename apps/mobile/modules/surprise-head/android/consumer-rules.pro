# MediaPipe 0.10.21's protobuf-lite schemas resolve their own generated fields
# by name (for example, MediaPipeLoggingProto.SystemInfo.platform_).
-keepclassmembers class com.google.mediapipe.** extends com.google.protobuf.GeneratedMessageLite {
    <fields>;
}

# MediaPipe packs task options into protobuf Any before loading the graph.
-keepclassmembers class com.google.protobuf.Any {
    <fields>;
}
