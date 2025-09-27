import React from 'react';
import { SparklesIcon } from './icons/SparklesIcon';
import { DownloadIcon } from './icons/DownloadIcon';

interface ResultDisplayProps {
  originalImage: string | null;
  generatedImage: string | null;
  generatedVideoUrl: string | null;
  isLoading: boolean;
  responseText: string | null;
  onDownload: () => void;
  currentMode: 'image' | 'video' | 'text';
  isGeneratingVideo: boolean;
  loadingMessage?: string;
}

const MediaContainer: React.FC<{
  src: string | null;
  videoSrc?: string | null;
  title: string;
  isLoading?: boolean;
  loadingMessage?: string;
  onDownload: () => void;
  showDownload: boolean;
}> = ({ src, videoSrc, title, isLoading = false, loadingMessage, onDownload, showDownload }) => {
  return (
    <div className="w-full">
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-lg font-semibold text-gray-300">{title}</h3>
        {showDownload && (
          <button 
            onClick={onDownload} 
            className="p-2 rounded-full text-gray-400 hover:bg-gray-600 hover:text-white transition-colors"
            aria-label="Скачать сгенерированный файл"
            title="Скачать"
          >
            <DownloadIcon className="w-5 h-5" />
          </button>
        )}
      </div>
      <div className="aspect-square w-full bg-gray-700 rounded-lg overflow-hidden relative flex items-center justify-center border border-gray-600">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center text-center p-4">
             <svg className="animate-spin h-8 w-8 text-white mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            <p className="text-gray-300">{loadingMessage || 'Генерация...'}</p>
          </div>
        ) : videoSrc ? (
            <video src={videoSrc} controls autoPlay loop muted className="object-contain w-full h-full" />
        ) : src ? (
          <img src={src} alt={title} className="object-contain w-full h-full" />
        ) : (
          <div className="text-gray-500">Результат появится здесь</div>
        )}
      </div>
    </div>
  );
};


const ResultDisplay: React.FC<ResultDisplayProps> = ({ 
    originalImage, 
    generatedImage, 
    generatedVideoUrl,
    isLoading, 
    responseText, 
    onDownload, 
    currentMode, 
    isGeneratingVideo,
    loadingMessage 
}) => {
  const generatedContentAvailable = !!generatedImage || !!generatedVideoUrl;

  if (!generatedContentAvailable && !isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center text-gray-500">
        <SparklesIcon className="w-16 h-16 mb-4 text-gray-600" />
        <h2 className="text-xl font-bold text-gray-400">Ваше творение ждет</h2>
        <p>
            {currentMode === 'text' 
                ? 'Опишите что-нибудь, чтобы увидеть магию!' 
                : 'Загрузите изображение и добавьте описание, чтобы увидеть магию!'}
        </p>
      </div>
    );
  }


  return (
    <div className="flex flex-col h-full">
        <h2 className="text-2xl font-bold text-center mb-4 text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-500">Результаты</h2>
        <div className={`grid ${currentMode === 'text' ? 'grid-cols-1 justify-items-center' : 'sm:grid-cols-2'} gap-4 flex-grow`}>
            {currentMode !== 'text' && (
              <MediaContainer src={originalImage} title="Оригинал" onDownload={() => {}} showDownload={false} />
            )}
            <MediaContainer 
                src={generatedImage} 
                videoSrc={generatedVideoUrl}
                title="Результат" 
                isLoading={isLoading} 
                loadingMessage={isGeneratingVideo ? loadingMessage : undefined}
                onDownload={onDownload}
                showDownload={generatedContentAvailable && !isLoading}
            />
        </div>
        {responseText && !isLoading && (
            <div className="mt-4 p-3 bg-gray-700 rounded-lg">
                <p className="text-sm text-gray-300">
                    <span className="font-semibold text-purple-400">Ответ ИИ:</span> {responseText}
                </p>
            </div>
        )}
    </div>
  );
};

export default ResultDisplay;
