import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, X, Sparkles, ArrowUpRight, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { AnyBrainItem, GraphEdge, TemporalFact } from '../types';

interface UniversalCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result: {
    summary: string;
    items: AnyBrainItem[];
    temporalFacts: TemporalFact[];
    edges: GraphEdge[];
  }) => void;
  onAddToInbox?: () => void;
}

export const UniversalCaptureModal: React.FC<UniversalCaptureModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onAddToInbox,
}) => {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extractionPreview, setExtractionPreview] = useState<{
    summary: string;
    items: AnyBrainItem[];
    temporalFacts: TemporalFact[];
    edges: GraphEdge[];
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const saveAfterRecordingRef = useRef(true);
  const discardRecordingRef = useRef(false);
  const activeTranscriptionJobRef = useRef<string | null>(null);
  const transcriptionRunRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const cancelActiveTranscription = async () => {
    transcriptionRunRef.current += 1;
    const jobId = activeTranscriptionJobRef.current;
    activeTranscriptionJobRef.current = null;
    setIsTranscribing(false);
    setTranscriptionProgress(0);

    if (jobId) {
      try {
        await fetch(`http://127.0.0.1:8765/api/transcribe/${encodeURIComponent(jobId)}`, {
          method: 'DELETE',
        });
      } catch {
        // The local engine may already be shutting down; there is nothing else to cancel.
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 100);
      setExtractionPreview(null);
      setErrorMsg(null);
    } else {
      stopRecording(false, true);
      void cancelActiveTranscription();
    }
  }, [isOpen]);

  const transcribeWithMaxima = async (blob: Blob) => {
    const runId = ++transcriptionRunRef.current;
    setIsTranscribing(true);
    setTranscriptionProgress(0);
    setErrorMsg(null);

    try {
      const extension = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm';
      const form = new FormData();
      form.append('file', new File([blob], `mysl-${Date.now()}.${extension}`, { type: blob.type || 'audio/webm' }));
      form.append('background', '1');
      form.append('language', 'pl');
      form.append('processing_profile', 'fast');
      form.append('model', 'small');

      const uploadResponse = await fetch('http://127.0.0.1:8765/api/transcribe', {
        method: 'POST',
        body: form,
      });
      const upload = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(upload.error || 'Silnik Maxima odrzucił nagranie.');

      if (typeof upload.transcript === 'string') return upload.transcript.trim();
      if (!upload.jobId) throw new Error('Silnik Maxima nie zwrócił identyfikatora transkrypcji.');
      if (runId !== transcriptionRunRef.current) {
        await fetch(`http://127.0.0.1:8765/api/transcribe/${encodeURIComponent(upload.jobId)}`, {
          method: 'DELETE',
        }).catch(() => undefined);
        throw new DOMException('Transkrypcja została anulowana.', 'AbortError');
      }
      activeTranscriptionJobRef.current = upload.jobId;

      const deadline = Date.now() + 10 * 60_000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 850));
        if (runId !== transcriptionRunRef.current) {
          throw new DOMException('Transkrypcja została anulowana.', 'AbortError');
        }
        const statusResponse = await fetch(`http://127.0.0.1:8765/api/transcribe/${encodeURIComponent(upload.jobId)}`);
        const status = await statusResponse.json();
        if (!statusResponse.ok) throw new Error(status.error || 'Nie udało się odczytać transkrypcji.');

        const rawProgress = Number(status.progress || 0);
        setTranscriptionProgress(Math.max(0, Math.min(99, Math.round(rawProgress <= 1 ? rawProgress * 100 : rawProgress))));

        if (status.status === 'done') {
          activeTranscriptionJobRef.current = null;
          return String(status.transcript || '').trim();
        }
        if (status.status === 'error' || status.status === 'cancelled') {
          throw new Error(status.error || 'Transkrypcja została przerwana.');
        }
      }

      await cancelActiveTranscription();
      throw new Error('Transkrypcja trwała zbyt długo. Spróbuj ponownie.');
    } finally {
      if (runId === transcriptionRunRef.current) {
        activeTranscriptionJobRef.current = null;
        setIsTranscribing(false);
        setTranscriptionProgress(0);
      }
    }
  };

  // Audio is recorded locally and transcribed by Maxima Whisper Engine v4.
  const startRecording = async () => {
    setErrorMsg(null);
    try {
      await cancelActiveTranscription();
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Ta przeglądarka nie obsługuje lokalnego nagrywania audio.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((type) =>
        MediaRecorder.isTypeSupported(type)
      );
      const recorder = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      saveAfterRecordingRef.current = true;
      discardRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        setErrorMsg('Nagrywanie zostało przerwane przez urządzenie audio.');
        setIsRecording(false);
      };

      recorder.onstop = async () => {
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        if (discardRecordingRef.current || audioChunksRef.current.length === 0) return;

        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        try {
          const transcript = await transcribeWithMaxima(blob);
          if (!transcript) throw new Error('Whisper nie rozpoznał mowy w nagraniu.');
          setText(transcript);
          if (saveAfterRecordingRef.current) await handleSubmit(transcript);
        } catch (error: any) {
          if (error?.name !== 'AbortError') {
            setErrorMsg(error.message || 'Nie udało się przetworzyć nagrania.');
          }
        }
      };

      recorder.start(1000);
      setIsRecording(true);
    } catch (err: any) {
      console.warn('Mic access error:', err);
      setErrorMsg(err.message || 'Nie udało się uzyskać dostępu do mikrofonu. Sprawdź uprawnienia aplikacji.');
      setIsRecording(false);
    }
  };

  const stopRecording = (saveAfter = false, discard = false) => {
    saveAfterRecordingRef.current = saveAfter;
    discardRecordingRef.current = discard;
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    mediaRecorderRef.current = null;
    if (discard) {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
  };

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording(true);
    } else {
      startRecording();
    }
  };

  const [executionTime, setExecutionTime] = useState<number | null>(null);

  const handleSubmit = async (overrideText?: string) => {
    const textToSubmit = (overrideText || text).trim();
    if (!textToSubmit) {
      setErrorMsg('Podaj treść lub skorzystaj z transkrypcji głosu.');
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);
    const startTimestamp = performance.now();

    try {
      const res = await fetch('/api/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToSubmit,
        }),
      });

      const data = await res.json();
      const measuredSeconds = Number(((performance.now() - startTimestamp) / 1000).toFixed(2));
      const backendSeconds = Number.isFinite(Number(data.processing_ms))
        ? Number((Number(data.processing_ms) / 1000).toFixed(2))
        : measuredSeconds;
      setExecutionTime(backendSeconds);
      if (!res.ok) {
        throw new Error(data.error || 'Nie udało się przetworzyć wypowiedzi.');
      }

      if (data.mode === 'zatwierdzanie') {
        if (onAddToInbox) onAddToInbox();
        onClose();
        return;
      }

      const previewData = {
        summary: data.summary || 'Zapisano pomyślnie.',
        items: data.created_items || [],
        temporalFacts: data.temporal_facts || [],
        edges: data.edges || [],
      };

      setExtractionPreview(previewData);
      onSuccess(previewData);

      // Fast auto-close after celebration
      setTimeout(() => {
        setText('');
        setExecutionTime(null);
        onClose();
      }, 950);
    } catch (err: any) {
      setErrorMsg(err.message || 'Wystąpił błąd podczas analizy.');
    } finally {
      setIsProcessing(false);
    }
  };

  const samplePrompts = [
    'Warto ogarnąć drukarkę w najbliższym czasie, żeby robić tatuaże, a drukarka jest niezbędna do tych tatuaży',
    'Wczoraj byłam z Kasią na kawie. Ma urodziny 11 kwietnia. Powiedziała, że uwielbia tulipany. Wpadłyśmy na pomysł stworzenia marki biżuterii. Jutro muszę jej wysłać inspiracje.',
    'W piątek o 15 idę do dentysty, a wcześniej muszę odebrać paczkę z paczkomatu.',
    'Teraz zdecydowanie bardziej podoba mi się błękit niż różowy.',
    'Pomysł: minimalistyczna seria biżuterii z surowego srebra i sesja w opuszczonej szklarni.',
  ];

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs transition-opacity"
    >
      <div className="relative w-full max-w-2xl bg-[#F7F6F2] rounded-2xl shadow-2xl border border-[#E9E8E5] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E9E8E5] bg-white/70">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#8C7CF0]" />
            <h2 id="capture-title" className="text-lg font-serif-editorial font-medium text-[#202020]">
              Universal Capture — Powiedz raz. Zapamiętaj na zawsze.
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Zamknij okno przechwytywania"
            className="p-1.5 text-[#707070] hover:text-[#202020] hover:bg-[#E9E8E5] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* Quick Speed & Feature indicator */}
          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#D9D0FF]/30 border border-[#8C7CF0]/20 text-[11px] text-[#404040]">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-[#202020]">Silnik błyskawicznego zapisu (sub-second AI capture)</span>
            </div>
            <span className="text-[#606060]">Głos / Tekst → Automatyczne relacje w mózgu</span>
          </div>

          {/* Audio recording status banner */}
          {isRecording && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-[#D9D0FF]/40 border border-[#8C7CF0]/40">
              <div className="flex items-center gap-2 text-sm text-[#202020] font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                <Mic className="w-4 h-4 text-[#8C7CF0]" />
                <span>Nagrywam lokalnie — po zatrzymaniu Maxima utworzy transkrypt.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => stopRecording(true)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-[#8C7CF0] text-white font-semibold cursor-pointer shadow-xs hover:bg-[#7a68e8] transition-colors"
                >
                  ⚡ Zakończ i Zapisz od razu
                </button>
                <button
                  onClick={() => stopRecording(false)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-white border border-[#E9E8E5] text-[#404040] hover:text-[#202020] cursor-pointer"
                >
                  Tylko zatrzymaj
                </button>
              </div>
            </div>
          )}

          {isTranscribing && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-violet-50 border border-violet-200 text-sm text-[#202020]">
              <RefreshCw className="w-4 h-4 animate-spin text-[#8C7CF0] shrink-0" />
              <div className="flex-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">Maxima Whisper transkrybuje nagranie…</span>
                  <span className="text-xs text-[#707070]">{transcriptionProgress}%</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-violet-100 overflow-hidden">
                  <div
                    className="h-full bg-[#8C7CF0] transition-all duration-300"
                    style={{ width: `${Math.max(4, transcriptionProgress)}%` }}
                  />
                </div>
              </div>
              <button
                onClick={() => void cancelActiveTranscription()}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-violet-200 text-xs font-semibold text-[#505050] hover:text-rose-600 hover:border-rose-200 cursor-pointer"
              >
                Anuluj
              </button>
            </div>
          )}

          {/* Text Input area */}
          <div className="relative">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Np. Warto ogarnąć drukarkę w najbliższym czasie, żeby robić tatuaże... lub naciśnij 'Mów teraz'"
              rows={4}
              className="w-full p-4 rounded-xl bg-white border border-[#E9E8E5] text-[#202020] placeholder-[#A09E97] focus:outline-hidden focus:border-[#8C7CF0] focus:ring-1 focus:ring-[#8C7CF0] text-sm leading-relaxed resize-none transition-all shadow-inner/10"
            />

          </div>

          {/* Prompt chips */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[#707070] font-medium">
                Przykłady naturalnych wypowiedzi (kliknij, aby przetestować):
              </span>
              <span className="text-[10px] text-[#8C7CF0] font-semibold">1-kliknięcie</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {samplePrompts.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setText(p);
                    handleSubmit(p);
                  }}
                  title="Kliknij, aby natychmiast sprawdzić analizę i połączenia"
                  className="text-left text-xs px-2.5 py-1.5 rounded-lg bg-white border border-[#E9E8E5] hover:border-[#8C7CF0] hover:bg-[#D9D0FF]/20 text-[#404040] hover:text-[#202020] transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-[#8C7CF0] shrink-0" />
                  <span>„{p.slice(0, 50)}...”</span>
                </button>
              ))}
            </div>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Extraction Result Summary */}
          {extractionPreview && (
            <div className="p-4 rounded-xl bg-[#D9D0FF]/25 border border-[#8C7CF0]/40 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#202020]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{extractionPreview.summary}</span>
                </div>
                {executionTime !== null && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                    ⚡ Błyskawicznie: {executionTime}s
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {extractionPreview.items.map((item, idx) => (
                  <div key={idx} className="p-2.5 bg-white rounded-lg border border-[#E9E8E5] shadow-2xs">
                    <div className="flex items-center justify-between text-[#8C7CF0] font-medium mb-1">
                      <span className="uppercase tracking-wider text-[10px]">{item.type}</span>
                      {item.target_date && <span className="text-[10px] text-[#707070]">{item.target_date}</span>}
                    </div>
                    <p className="font-semibold text-[#202020] truncate">{item.title}</p>
                    <p className="text-[#606060] text-[11px] line-clamp-2 mt-0.5">{item.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="px-6 py-4 bg-white/80 border-t border-[#E9E8E5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {/* Microphone Button */}
            <button
              onClick={toggleRecording}
              disabled={isTranscribing || isProcessing}
              aria-label={isRecording ? 'Zatrzymaj nagrywanie' : 'Rozpocznij nagrywanie głosu'}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                isRecording
                  ? 'bg-rose-500 text-white animate-pulse'
                  : isTranscribing || isProcessing
                    ? 'bg-[#E9E8E5] text-[#909090] cursor-not-allowed'
                  : 'bg-[#E9E8E5] hover:bg-[#D9D0FF] text-[#202020]'
              }`}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#8C7CF0]" />}
              <span>{isRecording ? 'Zatrzymaj i zapisz' : isTranscribing ? 'Transkrybuję…' : 'Mów teraz'}</span>
            </button>

          </div>

          {/* Submit Button */}
          <button
            onClick={() => handleSubmit()}
            disabled={isProcessing || isTranscribing || !text.trim()}
            aria-label="Przetwórz i połącz w splot"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              isProcessing || isTranscribing || !text.trim()
                ? 'bg-[#E9E8E5] text-[#909090] cursor-not-allowed'
                : 'bg-[#202020] hover:bg-[#8C7CF0] text-white shadow-xs active:scale-95'
            }`}
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-[#D9D0FF]" />
                <span>Analizuję i łączę w pamięci...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#D9D0FF]" />
                <span>Zapisz w mózgu</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
