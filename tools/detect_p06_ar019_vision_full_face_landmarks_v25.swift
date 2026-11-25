#!/usr/bin/env swift
// Per-frame P06 AR019 full facial-landmark geometry for privacy verification.
// This utility emits point coordinates only; it never writes source pixels,
// face crops, embeddings, or inferred identity information.

import AVFoundation
import Foundation
import Vision

struct PixelPoint: Codable {
    let x: Double
    let y: Double
}

struct FaceGeometry: Codable {
    let bbox: [Double]
    let landmarkRegions: [String: [PixelPoint]]
}

struct FrameGeometry: Codable {
    let frame: Int
    let faces: [FaceGeometry]
}

struct GeometryDocument: Codable {
    let schemaVersion: Int
    let detector: String
    let sourcePath: String
    let frameRate: Int
    let frameCount: Int
    let width: Int
    let height: Int
    let requiredRegions: [String]
    let frames: [FrameGeometry]
}

func usage() -> Never {
    fputs("usage: detect_p06_ar019_vision_full_face_landmarks_v25.swift INPUT_MP4 OUTPUT_JSON FRAME_COUNT FPS\\n", stderr)
    exit(2)
}

guard CommandLine.arguments.count == 5,
      let frameCount = Int(CommandLine.arguments[3]),
      let frameRate = Int32(CommandLine.arguments[4]),
      frameCount > 0,
      frameRate > 0 else {
    usage()
}

let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard FileManager.default.fileExists(atPath: sourceURL.path) else {
    fputs("source does not exist\\n", stderr)
    exit(2)
}
guard !FileManager.default.fileExists(atPath: outputURL.path) else {
    fputs("refusing to overwrite output\\n", stderr)
    exit(2)
}

let requiredRegions = [
    "allPoints", "faceContour", "leftEyebrow", "rightEyebrow", "leftEye", "rightEye",
    "nose", "noseCrest", "medianLine", "outerLips", "innerLips",
    "leftPupil", "rightPupil"
]

func pixelPoints(_ region: VNFaceLandmarkRegion2D?, _ faceBox: CGRect, width: Int, height: Int) -> [PixelPoint] {
    guard let region else { return [] }
    return region.normalizedPoints.map { point in
        let x = (faceBox.origin.x + point.x * faceBox.width) * Double(width)
        let y = (1.0 - (faceBox.origin.y + point.y * faceBox.height)) * Double(height)
        return PixelPoint(x: Double(x), y: Double(y))
    }
}

let asset = AVURLAsset(url: sourceURL)
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero

var frames: [FrameGeometry] = []
frames.reserveCapacity(frameCount)
var outputWidth = 0
var outputHeight = 0

for frame in 0..<frameCount {
    let time = CMTime(value: CMTimeValue(frame), timescale: frameRate)
    do {
        let image = try generator.copyCGImage(at: time, actualTime: nil)
        outputWidth = image.width
        outputHeight = image.height
        let request = VNDetectFaceLandmarksRequest()
        let handler = VNImageRequestHandler(cgImage: image, orientation: .up, options: [:])
        try handler.perform([request])
        let faces = (request.results ?? []).map { face -> FaceGeometry in
            let raw = face.boundingBox
            let x = max(0.0, raw.origin.x * Double(image.width))
            let y = max(0.0, (1.0 - raw.origin.y - raw.height) * Double(image.height))
            let width = min(Double(image.width) - x, raw.width * Double(image.width))
            let height = min(Double(image.height) - y, raw.height * Double(image.height))
            let landmarks = face.landmarks
            var regions: [String: [PixelPoint]] = [:]
            regions["allPoints"] = pixelPoints(landmarks?.allPoints, raw, width: image.width, height: image.height)
            regions["faceContour"] = pixelPoints(landmarks?.faceContour, raw, width: image.width, height: image.height)
            regions["leftEyebrow"] = pixelPoints(landmarks?.leftEyebrow, raw, width: image.width, height: image.height)
            regions["rightEyebrow"] = pixelPoints(landmarks?.rightEyebrow, raw, width: image.width, height: image.height)
            regions["leftEye"] = pixelPoints(landmarks?.leftEye, raw, width: image.width, height: image.height)
            regions["rightEye"] = pixelPoints(landmarks?.rightEye, raw, width: image.width, height: image.height)
            regions["nose"] = pixelPoints(landmarks?.nose, raw, width: image.width, height: image.height)
            regions["noseCrest"] = pixelPoints(landmarks?.noseCrest, raw, width: image.width, height: image.height)
            regions["medianLine"] = pixelPoints(landmarks?.medianLine, raw, width: image.width, height: image.height)
            regions["outerLips"] = pixelPoints(landmarks?.outerLips, raw, width: image.width, height: image.height)
            regions["innerLips"] = pixelPoints(landmarks?.innerLips, raw, width: image.width, height: image.height)
            regions["leftPupil"] = pixelPoints(landmarks?.leftPupil, raw, width: image.width, height: image.height)
            regions["rightPupil"] = pixelPoints(landmarks?.rightPupil, raw, width: image.width, height: image.height)
            return FaceGeometry(bbox: [x, y, width, height], landmarkRegions: regions)
        }
        frames.append(FrameGeometry(frame: frame, faces: faces))
    } catch {
        frames.append(FrameGeometry(frame: frame, faces: []))
    }
    if (frame + 1) % 30 == 0 || frame + 1 == frameCount {
        fputs("full landmarks \(frame + 1)/\(frameCount)\\n", stderr)
    }
}

guard outputWidth > 0, outputHeight > 0 else {
    fputs("could not decode source frames\\n", stderr)
    exit(1)
}
let document = GeometryDocument(
    schemaVersion: 1,
    detector: "macOS Vision VNDetectFaceLandmarksRequest all required facial regions",
    sourcePath: sourceURL.path,
    frameRate: Int(frameRate),
    frameCount: frameCount,
    width: outputWidth,
    height: outputHeight,
    requiredRegions: requiredRegions,
    frames: frames
)
do {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    try encoder.encode(document).write(to: outputURL, options: [.atomic])
} catch {
    fputs("failed to write geometry JSON: \(error)\\n", stderr)
    exit(1)
}
