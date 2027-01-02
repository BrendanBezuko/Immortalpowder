// Turns a folder of photos taken round one thing into a textured 3D model, with the photogrammetry that is part of macOS.
//   swiftc -O scripts/photos/object.swift -o <somewhere>/object && <somewhere>/object <photo folder> <out.usdz> [preview|reduced|medium|full]
import Foundation
import RealityKit

let a = CommandLine.arguments
guard a.count > 2, PhotogrammetrySession.isSupported else { print("usage: object <photo folder> <out.usdz> [detail] (needs Apple silicon)"); exit(2) }
let levels: [String: PhotogrammetrySession.Request.Detail] = ["preview": .preview, "reduced": .reduced, "medium": .medium, "full": .full]
var conf = PhotogrammetrySession.Configuration()
conf.featureSensitivity = .high // snow and grey rock have little to hold on to
conf.isObjectMaskingEnabled = false // a rock stands on the ground: the ground helps to line the photos up
let session = try PhotogrammetrySession(input: URL(fileURLWithPath: a[1], isDirectory: true), configuration: conf)
Task {
  do {
    for try await out in session.outputs {
      switch out {
      case .requestProgress(_, let f): print(String(format: "[%3.0f%%]", f * 100)); fflush(stdout)
      case .invalidSample(let id, let why): print("photo \(id) cannot be used: \(why)")
      case .skippedSample(let id): print("photo \(id) skipped")
      case .requestError(_, let e): print("FAILED: \(e)"); exit(1)
      case .processingComplete: print("done"); exit(0)
      default: break
      }
    }
  } catch { print("FAILED: \(error)"); exit(1) }
}
try session.process(requests: [.modelFile(url: URL(fileURLWithPath: a[2]), detail: levels[a.count > 3 ? a[3] : "medium"] ?? .medium)])
RunLoop.main.run()
