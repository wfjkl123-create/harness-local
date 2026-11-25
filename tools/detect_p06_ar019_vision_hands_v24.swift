#!/usr/bin/env swift
// Per-frame hand geometry audit for the locked P06 AR019 source.
//
// This tool emits only Vision hand-pose coordinates and confidences.  It
// deliberately never writes image pixels, biometric embeddings, or crops.
// A later renderer can use the result only as a conservative non-head
// collision gate; it is not a hand segmentation model.

import AVFoundation
import Foundation
import Vision

struct HandPoint: Codable {
    let joint: String
    let x: Double
    let y: Double
    let confidence: Float
}

struct HandGeometry: Codable {
    let bbox: [Double]?
    let points: [HandPoint]
}

struct FrameHands: Codable {
    let frame: Int
    let hands: [HandGeometry]
}

struct HandDocument: Codable {
    let schemaVersion: Int
    let detector: String
    let sourcePath: String
    let minimumConfidence: Float
    let frameRate: Int
    let frameCount: Int
    let width: Int
    let height: Int
    let frames: [FrameHands]
}

func usage() -> Never {
    fputs("usage: detect_p06_ar019_vision_hands_v24.swift INPUT_MP4 OUTPUT_JSON FRAME_COUNT FPS [MIN_CONFIDENCE]\\n", stderr)
    exit(2)
}

guard CommandLine.arguments.count == 5 || CommandLine.arguments.count == 6,
      let frameCount = Int(CommandLine.arguments[3]),
      let frameRate = Int32(CommandLine.arguments[4]),
      frameCount > 0,
      frameRate > 0 else {
    usage()
}

let minimumConfidence = CommandLine.arguments.count == 6
    ? (Float(CommandLine.arguments[5]) ?? -1)
    : 0.20
guard minimumConfidence >= 0, minimumConfidence <= 1 else {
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

let asset = AVURLAsset(url: sourceURL)
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero

let request = VNDetectHumanHandPoseRequest()
request.maximumHandCount = 6

var frames: [FrameHands] = []
frames.reserveCapacity(frameCount)
var outputWidth = 0
var outputHeight = 0

for frame in 0..<frameCount {
    let time = CMTime(value: CMTimeValue(frame), timescale: frameRate)
    do {
        let image = try generator.copyCGImage(at: time, actualTime: nil)
        outputWidth = image.width
        outputHeight = image.height
        let handler = VNImageRequestHandler(cgImage: image, orientation: .up, options: [:])
        try handler.perform([request])
        var detectedHands: [HandGeometry] = []
        for observation in request.results ?? [] {
            let recognized = try observation.recognizedPoints(.all)
            let points = recognized.compactMap { joint, point -> HandPoint? in
                guard point.confidence >= minimumConfidence else { return nil }
                return HandPoint(
                    joint: String(describing: joint),
                    x: point.location.x * Double(image.width),
                    y: (1.0 - point.location.y) * Double(image.height),
                    confidence: point.confidence
                )
            }.sorted { $0.joint < $1.joint }
            let bbox: [Double]?
            if points.isEmpty {
                bbox = nil
            } else {
                bbox = [
                    points.map { $0.x }.min()!,
                    points.map { $0.y }.min()!,
                    points.map { $0.x }.max()!,
                    points.map { $0.y }.max()!
                ]
            }
            detectedHands.append(HandGeometry(bbox: bbox, points: points))
        }
        frames.append(FrameHands(frame: frame, hands: detectedHands))
    } catch {
        frames.append(FrameHands(frame: frame, hands: []))
    }
    if (frame + 1) % 30 == 0 || frame + 1 == frameCount {
        fputs("vision hands \(frame + 1)/\(frameCount)\n", stderr)
    }
}

guard outputWidth > 0, outputHeight > 0 else {
    fputs("could not decode source frames\\n", stderr)
    exit(1)
}

let document = HandDocument(
    schemaVersion: 1,
    detector: "macOS Vision VNDetectHumanHandPoseRequest high-confidence joints only",
    sourcePath: sourceURL.path,
    minimumConfidence: minimumConfidence,
    frameRate: Int(frameRate),
    frameCount: frameCount,
    width: outputWidth,
    height: outputHeight,
    frames: frames
)
do {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    try encoder.encode(document).write(to: outputURL, options: [.atomic])
} catch {
    fputs("failed to write hand geometry JSON: \\(error)\\n", stderr)
    exit(1)
}
