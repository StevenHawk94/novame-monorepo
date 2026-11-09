# MediaPipe's protobuf-lite schemas resolve their own generated fields
# by name (for example, MediaPipeLoggingProto.SystemInfo.platform_).
-keepclassmembers class com.google.mediapipe.** extends com.google.protobuf.GeneratedMessageLite {
    <fields>;
}

# MediaPipe packs task options into protobuf Any before loading the graph.
-keepclassmembers class com.google.protobuf.Any {
    <fields>;
}

# Java symbols looked up by MediaPipe Tasks Vision JNI. See upstream framework/proguard.pgcfg.
-keep class com.google.mediapipe.framework.MediaPipeException {
    <init>(int, java.lang.String);
    <init>(int, byte[]);
}
-keep class com.google.mediapipe.framework.ProtoUtil$SerializedMessage {
    java.lang.String typeName;
    byte[] value;
}
-keep class com.google.mediapipe.framework.Packet {
    public static com.google.mediapipe.framework.Packet create(long);
    public long getNativeHandle();
    public void release();
}
-keep class com.google.mediapipe.framework.PacketCreator {
    void releaseWithSyncToken(long, com.google.mediapipe.framework.TextureReleaseCallback);
}
-keep interface com.google.mediapipe.framework.PacketListCallback {
    public void process(java.util.List);
}
