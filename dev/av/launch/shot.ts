import type { Vector3, PerspectiveCamera } from 'three';
export type Frame = {
  camera: PerspectiveCamera;
  position: Vector3;
  theta: number;
  distance: number;
  height: number;
  pitch: number;
  seconds: number;
  length: number;
};
export type Pose = (p: Frame) => void;
