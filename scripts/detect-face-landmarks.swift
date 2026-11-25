#!/usr/bin/env swift
// Deterministically obtain macOS Vision face/feature boxes for each source frame.
// The JSON output is intentionally only geometry: no pixels or biometric embedding
// is retained.  It is used by derive-summer-bra-face-blur-v1.py to blur the original
// eyes/nose/mouth control region while retaining the source motion and camera path.

import AVFoundation
import Foundation
import Vision

struct FrameGeometry: Codable {
    let frame: Int
    let bbox: [Double]?
    let featureBox: [Double]?
}

struct GeometryDocument: Codable {
    let schemaVersion: Int
    let sourcePath: String
    let frameRate: Int
    let frameCount: Int
    let width: Int
    let height: Int
    let frames: [FrameGeometry]
}

func usage() -> Never {
    fputs("usage: detect-face-landmarks.swift INPUT_MP4 OUTPUT_JSON FRAME_COUNT FPS\n", stderr)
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
    fputs("source file does not exist: \(sourceURL.path)\n", stderr)
    exit(2)
}
guard !FileManager.default.fileExists(atPath: outputURL.path) else {
    fputs("refusing to overwrite output: \(outputURL.path)\n", stderr)
    exit(2)
}

let asset = AVURLAsset(url: sourceURL)
let imageGenerator = AVAssetImageGenerator(asset: asset)
imageGenerator.appliesPreferredTrackTransform = true
imageGenerator.requestedTimeToleranceBefore = .zero
imageGenerator.requestedTimeToleranceAfter = .zero

func normalizedToPixel(_ point: CGPoint, _ faceBox: CGRect, width: Int, height: Int) -> CGPoint {
    let x = faceBox.origin.x + point.x * faceBox.width
    let y = faceBox.origin.y + point.y * faceBox.height
    return CGPoint(x: x * Double(width), y: (1.0 - y) * Double(height))
}

func points(_ region: VNFaceLandmarkRegion2D?, _ faceBox: CGRect, width: Int, height: Int) -> [CGPoint] {
    guard let region else { return [] }
    return region.normalizedPoints.map { normalizedToPixel($0, faceBox, width: width, height: height) }
}

var outputFrames: [FrameGeometry] = []
outputFrames.reserveCapacity(frameCount)
var outputWidth = 0
var outputHeight = 0

for frame in 0..<frameCount {
    let time = CMTime(value: CMTimeValue(frame), timescale: frameRate)
    do {
        let image = try imageGenerator.copyCGImage(at: time, actualTime: nil)
        outputWidth = image.width
        outputHeight = image.height
        let request = VNDetectFaceLandmarksRequest()
        let handler = VNImageRequestHandler(cgImage: image, orientation: .up, options: [:])
        try handler.perform([request])
        guard let face = (request.results ?? []).max(by: { $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height }) else {
            outputFrames.append(FrameGeometry(frame: frame, bbox: nil, featureBox: nil))
            continue
        }
        let raw = face.boundingBox
        let bboxX = max(0.0, raw.origin.x * Double(image.width))
        let bboxY = max(0.0, (1.0 - raw.origin.y - raw.height) * Double(image.height))
        let bboxW = min(Double(image.width) - bboxX, raw.width * Double(image.width))
        let bboxH = min(Double(image.height) - bboxY, raw.height * Double(image.height))
        let bbox = [bboxX, bboxY, bboxW, bboxH]

        let landmarks = face.landmarks
        var keyPoints: [CGPoint] = []
        keyPoints += points(landmarks?.leftEyebrow, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.rightEyebrow, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.leftEye, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.rightEye, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.nose, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.outerLips, raw, width: image.width, height: image.height)
        keyPoints += points(landmarks?.innerLips, raw, width: image.width, height: image.height)
        guard let minX = keyPoints.map(\.x).min(),
              let maxX = keyPoints.map(\.x).max(),
              let minY = keyPoints.map(\.y).min(),
              let maxY = keyPoints.map(\.y).max() else {
            outputFrames.append(FrameGeometry(frame: frame, bbox: bbox, featureBox: nil))
            continue
        }
        // A fixed face-relative margin prevents eye/nose/mouth edges leaking when the
        // subject turns.  It intentionally excludes hairline, ears and jaw contour.
        let marginX = max(10.0, bboxW * 0.12)
        let marginY = max(10.0, bboxH * 0.10)
        let featureX = max(0.0, minX - marginX)
        let featureY = max(0.0, minY - marginY)
        let featureRight = min(Double(image.width), maxX + marginX)
        let featureBottom = min(Double(image.height), maxY + marginY)
        let featureBox = [featureX, featureY, featureRight - featureX, featureBottom - featureY]
        outputFrames.append(FrameGeometry(frame: frame, bbox: bbox, featureBox: featureBox))
    } catch {
        outputFrames.append(FrameGeometry(frame: frame, bbox: nil, featureBox: nil))
    }
    if (frame + 1) % 60 == 0 || frame + 1 == frameCount {
        fputs("landmarks \(frame + 1)/\(frameCount)\n", stderr)
    }
}

guard outputWidth > 0, outputHeight > 0 else {
    fputs("could not read any source video frame\n", stderr)
    exit(1)
}
let document = GeometryDocument(
    schemaVersion: 1,
    sourcePath: sourceURL.path,
    frameRate: Int(frameRate),
    frameCount: frameCount,
    width: outputWidth,
    height: outputHeight,
    frames: outputFrames
)
do {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    try encoder.encode(document).write(to: outputURL, options: [.atomic])
} catch {
    fputs("failed to write geometry JSON: \(error)\n", stderr)
    exit(1)
}
