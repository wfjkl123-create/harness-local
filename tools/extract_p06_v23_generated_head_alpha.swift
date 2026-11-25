#!/usr/bin/env swift
// Extract a true alpha matte from the generated v23 head/hair foreground.
// The input is already an ImageGen-produced target head; this uses macOS
// Vision only to produce a mechanical matte for compositing.  It never reads
// or uses the original P06 face, any retired state, or a source head mask.

import AppKit
import CoreImage
import Foundation
import Vision

guard CommandLine.arguments.count == 3 else {
    fputs("usage: extract_p06_v23_generated_head_alpha.swift INPUT.png OUTPUT.png\n", stderr)
    exit(64)
}

let inputURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
guard !FileManager.default.fileExists(atPath: outputURL.path) else {
    fputs("refusing to overwrite output: \(outputURL.path)\n", stderr)
    exit(65)
}

let request = VNGeneratePersonSegmentationRequest()
request.qualityLevel = .accurate
let handler = VNImageRequestHandler(url: inputURL, options: [:])
do {
    try handler.perform([request])
} catch {
    fputs("Vision person segmentation failed: \(error)\n", stderr)
    exit(66)
}

guard let observation = request.results?.first as? VNPixelBufferObservation else {
    fputs("Vision returned no person segmentation observation\n", stderr)
    exit(67)
}

let ciImage = CIImage(cvPixelBuffer: observation.pixelBuffer)
let context = CIContext(options: [.cacheIntermediates: false])
do {
    try context.writePNGRepresentation(
        of: ciImage,
        to: outputURL,
        format: .L8,
        colorSpace: CGColorSpaceCreateDeviceGray()
    )
} catch {
    fputs("unable to write alpha matte: \(error)\n", stderr)
    exit(68)
}

let size = ciImage.extent.integral.size
print("wrote Vision person matte \(Int(size.width))x\(Int(size.height)) to \(outputURL.path)")
