import React, { useState, useCallback, useEffect } from 'react';
import { editImageWithGemini, generateVideoWithGemini, generateImageFromText, generateVideoFromText } from './services/geminiService';
import ImageUploader from './components/ImageUploader';
import ResultDisplay from './components/ResultDisplay';
import { SparklesIcon } from './components/icons/SparklesIcon';
import { downloadFile } from './utils/fileUtils';
import { PhotoIcon } from './components/icons/PhotoIcon';
import { VideoIcon } from './components/icons/VideoIcon';
import { TextIcon } from './components/icons/TextIcon';

// Расширяем window для доступа к Telegram.WebApp
declare global {
    interface Window {
        Telegram: {
            WebApp: any;
        };
    }
}

type Mode = 'image' | 'video' | 'text';
type TextOutput = 'image' | 'video';

const videoLoadingMessages = [
  'Прогрев AI модели...',
  'Анализ вашего запроса...',
  'Создание начальных кадров...',
  'Это может занять несколько минут...',
  'Сборка видеоряда...',
  'Почти готово, последние штрихи...',
];

function App() {
  const [mode, setMode] = useState<Mode>('image');
  const [textOutput, setTextOutput] = useState<TextOutput>('image');
  const [originalImageFile, setOriginalImageFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState<string>('');
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [responseText, setResponseText] = useState<string | null>(null);
  const [videoLoadingMessage, setVideoLoadingMessage] = useState<string>('');
  const [tg, setTg] = useState<any>(null);

  const isGeneratingVideo = isLoading && (mode === 'video' || (mode === 'text' && textOutput === 'video'));

  const getButtonText = useCallback(() => {
    if (mode === 'image') return 'Изменить Наряд';
    if (mode === 'video') return 'Создать Видео';
    if (mode === 'text') {
        return textOutput === 'image' ? 'Создать Изображение' : 'Создать Видео';
    }
    return 'Сгенерировать';
  }, [mode, textOutput]);

  const handleGenerate = useCallback(async () => {
    if ((mode !== 'text' && !originalImageFile) || !prompt) {
      setError(`Пожалуйста, ${mode !== 'text' ? 'загрузите изображение и ' : ''}добавьте описание.`);
      if (tg) tg.HapticFeedback.notificationOccurred('error');
      return;
    }

    setIsLoading(true);
    resetResults();
    if (tg) tg.HapticFeedback.impactOccurred('light');

    try {
      const onProgress = (message: string) => {
          setVideoLoadingMessage(message);
      };

      if (mode === 'image') {
        const { newImageBase64, text } = await editImageWithGemini(originalImageFile!, prompt);
        if (newImageBase64) {
          setGeneratedImage(`data:image/jpeg;base64,${newImageBase64}`);
          setResponseText(text);
        } else {
          setError('Модель ИИ не вернула изображение. Возможно, было возвращено предупреждение о безопасности или другой текст. ' + (text || ''));
          setResponseText(text);
        }
      } else if (mode === 'video') {
          const videoUrl = await generateVideoWithGemini(originalImageFile!, prompt, onProgress);
          setGeneratedVideoUrl(videoUrl);
      } else { // Text mode
        if (textOutput === 'image') {
          const { newImageBase64 } = await generateImageFromText(prompt);
          setGeneratedImage(`data:image/jpeg;base64,${newImageBase64}`);
        } else {
          const videoUrl = await generateVideoFromText(prompt, onProgress);
          setGeneratedVideoUrl(videoUrl);
        }
      }
      if (tg) tg.HapticFeedback.notificationOccurred('success');
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Произошла неизвестная ошибка.');
      if (tg) tg.HapticFeedback.notificationOccurred('error');
    } finally {
      setIsLoading(false);
    }
  }, [originalImageFile, prompt, mode, textOutput, tg]);

  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
        const webApp = window.Telegram.WebApp;
        setTg(webApp);
        webApp.ready();
        webApp.expand();

        // Адаптация темы
        document.body.style.backgroundColor = webApp.themeParams.bg_color || '#111827';
        document.body.style.color = webApp.themeParams.text_color || '#f9fafb';
        
        // Настройка главной кнопки
        webApp.MainButton.onClick(handleGenerate);
        
        return () => {
            webApp.MainButton.offClick(handleGenerate);
        }
    }
  }, [handleGenerate]);

  useEffect(() => {
    if (!tg) return;

    const isReady = !!prompt && (mode === 'text' || !!originalImageFile);
    
    if (isLoading) {
        tg.MainButton.setText('ГЕНЕРАЦИЯ...');
        tg.MainButton.showProgress();
        tg.MainButton.disable();
    } else {
        tg.MainButton.setText(getButtonText().toUpperCase());
        tg.MainButton.hideProgress();
        if (isReady) {
            tg.MainButton.enable();
        } else {
            tg.MainButton.disable();
        }
    }
    
    if (isReady && !isLoading) {
        tg.MainButton.show();
    } else if (!isLoading) {
        tg.MainButton.hide();
    }

  }, [tg, isLoading, prompt, originalImageFile, mode, getButtonText]);


  useEffect(() => {
    if (isGeneratingVideo) {
      let messageIndex = 0;
      setVideoLoadingMessage(videoLoadingMessages[messageIndex]);
      const interval = setInterval(() => {
        messageIndex = (messageIndex + 1) % videoLoadingMessages.length;
        setVideoLoadingMessage(videoLoadingMessages[messageIndex]);
      }, 4000);
      return () => clearInterval(interval);
    }
  }, [isGeneratingVideo]);

  const handleImageUpload = (file: File) => {
    setOriginalImageFile(file);
    setGeneratedImage(null);
    setGeneratedVideoUrl(null);
    setError(null);
    setResponseText(null);
  };
  
  const resetResults = () => {
      setGeneratedImage(null);
      setGeneratedVideoUrl(null);
      setError(null);
      setResponseText(null);
  }

  const handleModeChange = (newMode: Mode) => {
    if (mode === newMode) return;
    setMode(newMode);
    setPrompt('');
    resetResults();
    if (newMode === 'text') {
      setOriginalImageFile(null);
    }
    if (tg) tg.HapticFeedback.selectionChanged();
  }

  const handleDownload = () => {
      if (generatedImage) {
          downloadFile(generatedImage, 'generated-image.jpg');
      } else if (generatedVideoUrl) {
          downloadFile(generatedVideoUrl, 'generated-video.mp4');
      }
  };

  const promptConfig = {
      image: {
          label: '2. Опишите новый наряд',
          placeholder: 'например, черная кожаная куртка, синий деловой костюм, красное летнее платье'
      },
      video: {
          label: '2. Опишите сцену для видео',
          placeholder: 'например, крупный план улыбающегося человека, кадр с дрона, улетающего от человека'
      },
      text: {
          label: '1. Опишите, что вы хотите сгенерировать',
          placeholder: 'например, фотореалистичный портрет астронавта, 3D рендер тропического фрукта'
      }
  }

  return (
    <div className="min-h-screen p-4 sm:p-6 md:p-8" style={{ backgroundColor: tg?.themeParams.secondary_bg_color || '#111827' }}>
      <header className="w-full max-w-5xl text-center mb-6 mx-auto">
        <h1 className="text-4xl sm:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-500">
          AI Медиа Генератор
        </h1>
        <p style={{ color: tg?.themeParams.hint_color || '#9ca3af' }} className="mt-2">Редактируйте изображения или создавайте медиа из текста!</p>
      </header>
      
       <div className="flex justify-center items-center p-1 rounded-full bg-gray-800 border border-gray-700 mb-8 mx-auto max-w-max" style={{ backgroundColor: tg?.themeParams.bg_color, borderColor: tg?.themeParams.hint_color }}>
        <button
          onClick={() => handleModeChange('image')}
          className={`flex items-center justify-center px-4 sm:px-6 py-2 text-sm font-medium rounded-full transition-colors duration-300 ${mode === 'image' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
        >
          <PhotoIcon className="w-5 h-5 mr-2" />
          Редактор Изображений
        </button>
        <button
          onClick={() => handleModeChange('video')}
          className={`flex items-center justify-center px-4 sm:px-6 py-2 text-sm font-medium rounded-full transition-colors duration-300 ${mode === 'video' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
        >
          <VideoIcon className="w-5 h-5 mr-2" />
          Видео из Изображения
        </button>
        <button
          onClick={() => handleModeChange('text')}
          className={`flex items-center justify-center px-4 sm:px-6 py-2 text-sm font-medium rounded-full transition-colors duration-300 ${mode === 'text' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
        >
          <TextIcon className="w-5 h-5 mr-2" />
          Текст в Медиа
        </button>
      </div>

      <main className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-8 mx-auto">
        <div className="flex flex-col space-y-6 bg-gray-800 p-6 rounded-2xl shadow-lg border border-gray-700" style={{ backgroundColor: tg?.themeParams.bg_color, borderColor: tg?.themeParams.hint_color }}>
          {mode !== 'text' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" style={{ color: tg?.themeParams.text_color }}>1. Загрузите изображение</label>
              <ImageUploader onImageUpload={handleImageUpload} />
            </div>
          )}

          <div>
            <label htmlFor="prompt" className="block text-sm font-medium text-gray-300 mb-2" style={{ color: tg?.themeParams.text_color }}>
              {promptConfig[mode].label}
            </label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={promptConfig[mode].placeholder}
              rows={mode === 'text' ? 5 : 3}
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-3 text-white placeholder-gray-400 focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition"
              style={{ 
                  backgroundColor: tg?.themeParams.secondary_bg_color, 
                  borderColor: tg?.themeParams.hint_color,
                  color: tg?.themeParams.text_color,
                  '--tw-ring-color': tg?.themeParams.button_color
              }}
            />
          </div>

          {mode === 'text' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" style={{ color: tg?.themeParams.text_color }}>2. Выберите тип результата</label>
              <div className="flex justify-center items-center p-1 rounded-full bg-gray-700 border border-gray-600" style={{ backgroundColor: tg?.themeParams.secondary_bg_color, borderColor: tg?.themeParams.hint_color }}>
                <button
                    onClick={() => setTextOutput('image')}
                    className={`flex-1 text-center px-4 py-2 text-sm font-medium rounded-full transition-colors duration-300 ${textOutput === 'image' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-600'}`}
                >
                    Изображение
                </button>
                <button
                    onClick={() => setTextOutput('video')}
                    className={`flex-1 text-center px-4 py-2 text-sm font-medium rounded-full transition-colors duration-300 ${textOutput === 'video' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-600'}`}
                >
                    Видео
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-red-400 text-sm mt-4 text-center" style={{ color: tg?.themeParams.destructive_text_color || '#f87171' }}>{error}</p>}
        </div>
        
        <div className="bg-gray-800 p-6 rounded-2xl shadow-lg border border-gray-700" style={{ backgroundColor: tg?.themeParams.bg_color, borderColor: tg?.themeParams.hint_color }}>
          <ResultDisplay 
            originalImage={originalImageFile ? URL.createObjectURL(originalImageFile) : null}
            generatedImage={generatedImage}
            generatedVideoUrl={generatedVideoUrl}
            isLoading={isLoading}
            loadingMessage={videoLoadingMessage}
            isGeneratingVideo={isGeneratingVideo}
            responseText={responseText}
            onDownload={handleDownload}
            currentMode={mode}
          />
        </div>
      </main>
    </div>
  );
}

export default App;