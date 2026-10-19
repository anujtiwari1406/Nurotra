import { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config';

/**
 * useSpeechRecognition
 * Resilient, hybrid Speech Recognition hook for Nurotra.
 *
 * Tier 1: Real-time browser Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 * Tier 2: Seamless fallback to HTML5 MediaRecorder + backend Whisper transcription (/api/orchestrator/transcribe)
 *         whenever Google Speech services are blocked by Brave, ad-blockers, network firewalls, or browser incompatibility.
 */
export const useSpeechRecognition = (options = {}) => {
  const {
    lang,
    continuous = false, // false is significantly more stable in Chromium without triggering network disconnects
    interimResults = true,
    silenceTimeout = 6000,
    onResult,
    onError,
    onEnd
  } = options;

  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Keep latest callback refs without triggering re-renders
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);
  const onEndRef = useRef(onEnd);

  useEffect(() => { onResultRef.current = onResult; }, [onResult]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  useEffect(() => { onEndRef.current = onEnd; }, [onEnd]);

  const recognitionRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const silenceTimerRef = useRef(null);
  const accumulatedRef = useRef('');
  const hasLiveSpeechRef = useRef(false);
  const isManuallyStoppedRef = useRef(false);

  // Check hardware and browser support (Web Speech OR MediaRecorder)
  const isSupported = typeof window !== 'undefined' && !!(
    (window.SpeechRecognition || window.webkitSpeechRecognition) ||
    (navigator.mediaDevices && window.MediaRecorder)
  );

  const getFriendlyErrorMessage = (errCode) => {
    switch (errCode) {
      case 'not-allowed':
      case 'permission-denied':
        return 'Microphone permission was denied. Please allow microphone permissions in your browser address bar.';
      case 'no-speech':
        return 'No speech detected. Please speak closer to your microphone.';
      case 'audio-capture':
        return 'No microphone found or audio device is busy. Check your Windows audio input settings.';
      case 'network':
        return 'Browser cloud speech service unreachable. Using audio recorder fallback.';
      case 'not-supported':
        return 'Microphone input is not supported in this browser.';
      default:
        return `Speech error: ${errCode || 'Unknown'}`;
    }
  };

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const releaseMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch (e) {
        // Safe ignore
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    clearSilenceTimer();
    releaseMediaStream();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch (e) {
        // Safe ignore
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        // Safe ignore
      }
      mediaRecorderRef.current = null;
    }

    setIsListening(false);
    setIsTranscribing(false);
  }, [clearSilenceTimer, releaseMediaStream]);

  // Upload audio buffer to backend Whisper endpoint
  const uploadAndTranscribe = useCallback(async (audioBlob) => {
    try {
      setIsTranscribing(true);
      const formData = new FormData();
      formData.append('audio', audioBlob, 'voice_recording.webm');

      let token = null;
      try {
        const userStr = localStorage.getItem('nurotra_user');
        if (userStr) token = JSON.parse(userStr)?.token;
      } catch (e) {
        // ignore
      }

      const res = await axios.post(`${API_BASE_URL}/api/orchestrator/transcribe`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        timeout: 30000
      });

      const transcribedText = res.data?.text?.trim() || '';
      if (transcribedText) {
        accumulatedRef.current = accumulatedRef.current
          ? `${accumulatedRef.current} ${transcribedText}`
          : transcribedText;

        setTranscript(accumulatedRef.current);
        setInterimTranscript('');

        if (onResultRef.current) {
          onResultRef.current({
            transcript: accumulatedRef.current,
            interimTranscript: '',
            finalTranscript: accumulatedRef.current,
            isFinal: true
          });
        }

        if (onEndRef.current) {
          onEndRef.current(accumulatedRef.current.trim());
        }
      }
    } catch (err) {
      console.warn('[useSpeechRecognition] Whisper fallback failed:', err.response?.data || err.message);
      const msg = err.response?.data?.error || 'Speech transcription failed. Please try again.';
      setError('transcription-failed');
      setErrorMessage(msg);
      if (onErrorRef.current) {
        onErrorRef.current({ error: 'transcription-failed', message: msg });
      }
    } finally {
      setIsTranscribing(false);
      setIsListening(false);
    }
  }, []);

  const stopListening = useCallback(() => {
    isManuallyStoppedRef.current = true;
    clearSilenceTimer();

    // 1. Stop native recognition
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        // Safe ignore
      }
    }

    // 2. Stop MediaRecorder if running and evaluate fallback
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = async () => {
        releaseMediaStream();

        // If native SpeechRecognition already captured words, use them directly
        if (hasLiveSpeechRef.current && accumulatedRef.current.trim().length > 0) {
          setIsListening(false);
          setInterimTranscript('');
          if (onEndRef.current) {
            onEndRef.current(accumulatedRef.current.trim());
          }
          return;
        }

        // If native SpeechRecognition failed (e.g., network error in Brave/Chrome), fallback to Whisper
        if (recordedChunksRef.current.length > 0) {
          const mime = mediaRecorderRef.current?.mimeType || 'audio/webm';
          const audioBlob = new Blob(recordedChunksRef.current, { type: mime });
          if (audioBlob.size > 800) {
            await uploadAndTranscribe(audioBlob);
            return;
          }
        }

        setIsListening(false);
        setInterimTranscript('');
        if (onEndRef.current) {
          onEndRef.current(accumulatedRef.current.trim());
        }
      };

      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        releaseMediaStream();
        setIsListening(false);
      }
    } else {
      releaseMediaStream();
      setIsListening(false);
      setInterimTranscript('');
      if (onEndRef.current) {
        onEndRef.current(accumulatedRef.current.trim());
      }
    }
  }, [clearSilenceTimer, releaseMediaStream, uploadAndTranscribe]);

  const startListening = useCallback(async () => {
    if (!isSupported) {
      const msg = getFriendlyErrorMessage('not-supported');
      setError('not-supported');
      setErrorMessage(msg);
      if (onErrorRef.current) onErrorRef.current({ error: 'not-supported', message: msg });
      return;
    }

    // Reset previous session
    cleanup();
    setError(null);
    setErrorMessage('');
    accumulatedRef.current = '';
    hasLiveSpeechRef.current = false;
    setTranscript('');
    setInterimTranscript('');
    isManuallyStoppedRef.current = false;
    recordedChunksRef.current = [];

    // 1. Access microphone hardware stream to guarantee mic permissions & wake audio driver
    let stream = null;
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        // Initialize MediaRecorder fallback
        if (typeof MediaRecorder !== 'undefined') {
          let preferredMime = 'audio/webm';
          if (!MediaRecorder.isTypeSupported('audio/webm')) {
            if (MediaRecorder.isTypeSupported('audio/mp4')) preferredMime = 'audio/mp4';
            else if (MediaRecorder.isTypeSupported('audio/ogg')) preferredMime = 'audio/ogg';
            else if (MediaRecorder.isTypeSupported('audio/wav')) preferredMime = 'audio/wav';
          }

          try {
            const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
            recorder.ondataavailable = (event) => {
              if (event.data && event.data.size > 0) {
                recordedChunksRef.current.push(event.data);
              }
            };
            mediaRecorderRef.current = recorder;
            recorder.start(250);
          } catch (recErr) {
            console.warn('[useSpeechRecognition] MediaRecorder initialization warning:', recErr);
          }
        }
      }
    } catch (mediaErr) {
      console.warn('[useSpeechRecognition] Microphone permission error:', mediaErr);
      const isDenied = mediaErr.name === 'NotAllowedError' || mediaErr.name === 'PermissionDeniedError';
      const msg = isDenied
        ? 'Microphone access denied. Please click the microphone icon in your browser address bar to allow access.'
        : 'Microphone hardware unavailable or in use by another app.';
      setError(isDenied ? 'not-allowed' : 'audio-capture');
      setErrorMessage(msg);
      setIsListening(false);
      if (onErrorRef.current) {
        onErrorRef.current({ error: isDenied ? 'not-allowed' : 'audio-capture', message: msg });
      }
      return;
    }

    // 2. Mark listening as active
    setIsListening(true);

    // 3. Start native Web Speech recognition if supported
    const SpeechRecognitionClass = typeof window !== 'undefined' && (
      window.SpeechRecognition ||
      window.webkitSpeechRecognition
    );

    if (SpeechRecognitionClass) {
      try {
        const recognition = new SpeechRecognitionClass();
        recognition.continuous = continuous;
        recognition.interimResults = interimResults;
        recognition.lang = lang || (typeof navigator !== 'undefined' ? navigator.language : 'en-US') || 'en-US';

        recognition.onstart = () => {
          // Keep state active
        };

        recognition.onresult = (event) => {
          hasLiveSpeechRef.current = true;
          let interim = '';
          let finalChunk = '';

          for (let i = event.resultIndex; i < event.results.length; ++i) {
            const item = event.results[i];
            const text = item[0]?.transcript || '';
            if (item.isFinal) {
              finalChunk += text;
            } else {
              interim += text;
            }
          }

          if (finalChunk) {
            const trimmed = finalChunk.trim();
            if (trimmed) {
              accumulatedRef.current = accumulatedRef.current
                ? `${accumulatedRef.current} ${trimmed}`
                : trimmed;
            }
          }

          const currentFull = accumulatedRef.current
            ? (interim ? `${accumulatedRef.current} ${interim}` : accumulatedRef.current)
            : interim;

          setTranscript(accumulatedRef.current);
          setInterimTranscript(interim);

          if (onResultRef.current) {
            onResultRef.current({
              transcript: currentFull,
              interimTranscript: interim,
              finalTranscript: accumulatedRef.current,
              isFinal: !!finalChunk
            });
          }

          if (silenceTimeout > 0) {
            clearSilenceTimer();
            silenceTimerRef.current = setTimeout(() => {
              stopListening();
            }, silenceTimeout);
          }
        };

        recognition.onerror = (event) => {
          const errCode = event.error;

          // Benign idle pause
          if (errCode === 'no-speech' && !isManuallyStoppedRef.current) {
            return;
          }

          // If Chromium fails to reach speech.googleapis.com (e.g. Brave, adblocker, VPN, cloud drop),
          // DO NOT terminate the session. The user is still recording into MediaRecorder!
          if (errCode === 'network') {
            console.warn('[useSpeechRecognition] Browser speech server unreachable. Switched seamlessly to audio transcription.');
            return;
          }

          const msg = getFriendlyErrorMessage(errCode);
          console.warn('[useSpeechRecognition] Warning/Error:', errCode, msg);
          setError(errCode);
          setErrorMessage(msg);

          if (onErrorRef.current) {
            onErrorRef.current({ error: errCode, message: msg });
          }
        };

        recognition.onend = () => {
          // If native recognition ended on single utterance and MediaRecorder is active without live speech,
          // we let stopListening handle the finalization.
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
            setIsListening(false);
            setInterimTranscript('');
            clearSilenceTimer();
            if (onEndRef.current && isManuallyStoppedRef.current) {
              onEndRef.current(accumulatedRef.current.trim());
            }
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        console.warn('[useSpeechRecognition] Native SpeechRecognition start failed, relying on audio recorder:', err);
      }
    }
  }, [cleanup, clearSilenceTimer, continuous, getFriendlyErrorMessage, interimResults, isSupported, lang, silenceTimeout, stopListening]);

  const toggleListening = useCallback(() => {
    if (isListening || isTranscribing) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, isTranscribing, startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    accumulatedRef.current = '';
    setTranscript('');
    setInterimTranscript('');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return {
    isListening,
    isTranscribing,
    transcript,
    interimTranscript,
    error,
    errorMessage,
    isSupported,
    startListening,
    stopListening,
    toggleListening,
    resetTranscript
  };
};

export default useSpeechRecognition;
