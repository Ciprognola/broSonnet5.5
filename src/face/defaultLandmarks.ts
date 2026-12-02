import data from '../../assets/face/base.landmarks.json';
import { parseLandmarks, type FaceLandmarks } from './landmarks';

/** Landmarks of the approved base portrait, bundled with the module. */
export const DEFAULT_LANDMARKS: FaceLandmarks = parseLandmarks(data);
