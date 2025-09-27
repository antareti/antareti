import { GoogleGenAI, Modality } from "@google/genai";
import { fileToBase64, getMimeType } from '../utils/fileUtils';

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  throw new Error("API_KEY environment variable is not set.");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

interface EditImageResult {
  newImageBase64: string | null;
  text: string | null;
}

type GeminiApiContext = 'image' | 'video' | 'text-to-image' | 'text-to-video';

const handleGeminiApiError = (error: unknown, context: GeminiApiContext): Error => {
    const contextDescriptionMap: Record<GeminiApiContext, string> = {
        'image': 'редактирования изображения',
        'video': 'генерации видео (с изображением)',
        'text-to-image': 'генерации изображения из текста',
        'text-to-video': 'генерации видео из текста'
    };

    const prefixMap: Record<GeminiApiContext, string> = {
        'image': 'Не удалось обработать изображение с помощью Gemini',
        'video': 'Не удалось создать видео с помощью Gemini',
        'text-to-image': 'Не удалось сгенерировать изображение с помощью Gemini',
        'text-to-video': 'Не удалось сгенерировать видео с помощью Gemini'
    };
    
    console.error(`Ошибка при вызове Gemini API для ${contextDescriptionMap[context]}:`, error);

    if (!(error instanceof Error)) {
        return new Error(`Произошла неизвестная ошибка при обращении к Gemini API для ${contextDescriptionMap[context]}.`);
    }

    let message = error.message;
    
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('quota exceeded')) {
        return new Error("Ошибка: Квота использования API превышена. Пожалуйста, проверьте лимиты вашего API-ключа в Google AI Studio.");
    }
    
    try {
        const jsonMatch = message.match(/{.*}/);
        if (jsonMatch) {
            const parsedError = JSON.parse(jsonMatch[0]);
            if (parsedError.error?.message) {
                message = parsedError.error.message;
            }
        }
    } catch (e) {
        // Parsing failed, use the original message.
    }
    
    const prefix = prefixMap[context];

    return new Error(`${prefix}: ${message}`);
};

export const editImageWithGemini = async (imageFile: File, prompt: string): Promise<EditImageResult> => {
  const model = 'gemini-2.5-flash-image-preview';

  try {
    const base64Data = await fileToBase64(imageFile);
    const mimeType = getMimeType(imageFile.name) || 'image/jpeg';

    const imagePart = {
      inlineData: {
        data: base64Data,
        mimeType: mimeType,
      },
    };

    const textPart = {
      text: `Strictly follow the user's instructions. Change the clothing on the person in the image to: ${prompt}. Do not change the person's face, body, or the background.`,
    };

    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: [imagePart, textPart],
      },
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    let newImageBase64: string | null = null;
    let text: string | null = null;

    if (response.candidates && response.candidates.length > 0) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          newImageBase64 = part.inlineData.data;
        } else if (part.text) {
          text = (text || '') + part.text;
        }
      }
    }
    
    if (!newImageBase64 && !text) {
        const fallbackText = response.text;
        if(fallbackText) {
            text = fallbackText;
        }
    }

    if (!newImageBase64 && !text) {
      throw new Error("API вернул пустой ответ.");
    }

    return { newImageBase64, text };

  } catch (error) {
    throw handleGeminiApiError(error, 'image');
  }
};

export const generateImageFromText = async (prompt: string): Promise<{ newImageBase64: string }> => {
    const model = 'imagen-4.0-generate-001';
    try {
        const response = await ai.models.generateImages({
            model: model,
            prompt: prompt,
            config: {
              numberOfImages: 1,
              outputMimeType: 'image/jpeg',
              aspectRatio: '1:1',
            },
        });

        const newImageBase64 = response.generatedImages[0]?.image.imageBytes;

        if (!newImageBase64) {
            throw new Error("API вернул пустой ответ без изображения.");
        }

        return { newImageBase64 };

    } catch (error) {
        throw handleGeminiApiError(error, 'text-to-image');
    }
};

export const generateVideoWithGemini = async (
  imageFile: File,
  prompt: string,
  onProgress: (message: string) => void
): Promise<string> => {
  const model = 'veo-2.0-generate-001';
  try {
    onProgress('Кодирование изображения...');
    const base64Data = await fileToBase64(imageFile);
    const mimeType = getMimeType(imageFile.name) || 'image/jpeg';

    onProgress('Запуск задачи генерации видео...');
    let operation = await ai.models.generateVideos({
      model: model,
      prompt: prompt,
      image: {
        imageBytes: base64Data,
        mimeType: mimeType,
      },
      config: {
        numberOfVideos: 1,
      },
    });

    onProgress('Задача отправлена. Ожидание завершения...');
    let pollCount = 0;
    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      pollCount++;
      onProgress(`Проверка результатов (попытка ${pollCount})...`);
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }
    
    onProgress('Генерация завершена! Загрузка видео...');
    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;

    if (!downloadLink) {
      throw new Error("Не удалось создать видео. Попробуйте изменить запрос или использовать другое изображение, так как запрос мог быть отклонен по соображениям безопасности.");
    }

    const videoResponse = await fetch(`${downloadLink}&key=${API_KEY}`);
    if (!videoResponse.ok) {
      throw new Error(`Не удалось загрузить сгенерированный видеофайл. Статус: ${videoResponse.statusText}`);
    }

    const videoBlob = await videoResponse.blob();
    const videoUrl = URL.createObjectURL(videoBlob);
    onProgress('Видео готово!');
    return videoUrl;

  } catch (error) {
    throw handleGeminiApiError(error, 'video');
  }
};

export const generateVideoFromText = async (
  prompt: string,
  onProgress: (message: string) => void
): Promise<string> => {
  const model = 'veo-2.0-generate-001';
  try {
    onProgress('Запуск задачи генерации видео...');
    let operation = await ai.models.generateVideos({
      model: model,
      prompt: prompt,
      config: {
        numberOfVideos: 1,
      },
    });

    onProgress('Задача отправлена. Ожидание завершения...');
    let pollCount = 0;
    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      pollCount++;
      onProgress(`Проверка результатов (попытка ${pollCount})...`);
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }
    
    onProgress('Генерация завершена! Загрузка видео...');
    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;

    if (!downloadLink) {
      throw new Error("Не удалось создать видео. Попробуйте изменить запрос, так как он мог быть отклонен по соображениям безопасности.");
    }

    const videoResponse = await fetch(`${downloadLink}&key=${API_KEY}`);
    if (!videoResponse.ok) {
      throw new Error(`Не удалось загрузить сгенерированный видеофайл. Статус: ${videoResponse.statusText}`);
    }

    const videoBlob = await videoResponse.blob();
    const videoUrl = URL.createObjectURL(videoBlob);
    onProgress('Видео готово!');
    return videoUrl;

  } catch (error) {
    throw handleGeminiApiError(error, 'text-to-video');
  }
};