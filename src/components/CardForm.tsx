import { useState, useEffect } from 'react';
import type { Card } from '../lib/types';
import { useAssetUploader } from '../hooks/useAssetUploader';
import { db } from '../lib/db';
import { useI18n } from '../contexts/I18nContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faImage, faMusic, faTimes, faSpinner, faSave, faPaste } from '@fortawesome/free-solid-svg-icons';
import { v4 as uuidv4 } from 'uuid';

const generateId = () => uuidv4();

interface CardFormProps {
    initialCard?: Card;
    quizId: string;
    onSave: (card: Card) => void;
    onCancel: () => void;
}

export const CardForm = ({ initialCard, quizId, onSave, onCancel }: CardFormProps) => {
    const { t } = useI18n();
    const [targetSentence, setTargetSentence] = useState(initialCard?.targetSentence || '');
    const [promptHintText, setPromptHintText] = useState(initialCard?.promptHintText || '');
    const [variants, setVariants] = useState<string>(initialCard?.acceptedVariants.join(', ') || '');

    const [promptImageId, setPromptImageId] = useState<string | undefined>(initialCard?.promptImageId);
    const [promptHintImageId, setPromptHintImageId] = useState<string | undefined>(initialCard?.promptHintImageId);
    const [audioOverrideId, setAudioOverrideId] = useState<string | undefined>(initialCard?.audioOverrideId);

    // Preview blobs
    const [promptImageSrc, setPromptImageSrc] = useState<string | null>(null);
    const [promptHintImageSrc, setPromptHintImageSrc] = useState<string | null>(null);
    const [audioSrc, setAudioSrc] = useState<string | null>(null);

    const { uploadAsset, uploading } = useAssetUploader();

    // Load existing assets on mount
    useEffect(() => {
        const loadAssets = async () => {
            if (promptImageId) {
                const a = await db.getAsset(promptImageId);
                if (a) setPromptImageSrc(a.data);
            }
            if (promptHintImageId) {
                const a = await db.getAsset(promptHintImageId);
                if (a) setPromptHintImageSrc(a.data);
            }
            if (audioOverrideId) {
                const a = await db.getAsset(audioOverrideId);
                if (a) setAudioSrc(a.data);
            }
        };
        loadAssets();
    }, [promptImageId, promptHintImageId, audioOverrideId]);

    const handleSave = () => {
        if (!targetSentence.trim()) return;

        const newCard: Card = {
            id: initialCard?.id || generateId(),
            quizId,
            targetSentence: targetSentence.trim(),
            acceptedVariants: variants.split(',').map(s => s.trim()).filter(Boolean),
            promptHintText: promptHintText.trim() || undefined,
            promptImageId,
            promptHintImageId,
            audioOverrideId
        };
        onSave(newCard);
    };

    const processUpload = async (file: File, type: 'image' | 'audio', field: 'prompt' | 'hint' | 'audio') => {
        try {
            const id = await uploadAsset(file, type);
            const data = await db.getAsset(id); // Reload to get preview immediately or use reader

            if (field === 'prompt') {
                setPromptImageId(id);
                setPromptImageSrc(data?.data || null);
            } else if (field === 'hint') {
                setPromptHintImageId(id);
                setPromptHintImageSrc(data?.data || null);
            } else {
                setAudioOverrideId(id);
                setAudioSrc(data?.data || null);
            }
        } catch (err: any) {
            alert(err.message);
        }
    };

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'image' | 'audio', field: 'prompt' | 'hint' | 'audio') => {
        if (e.target.files && e.target.files[0]) {
            await processUpload(e.target.files[0], type, field);
        }
    };

    const handlePaste = async (e: React.ClipboardEvent, field: 'prompt' | 'hint') => {
        const items = e.clipboardData.items;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const file = items[i].getAsFile();
                if (file) {
                    e.preventDefault();
                    await processUpload(file, 'image', field);
                    break;
                }
            }
        }
    };

    const handlePasteClick = async (field: 'prompt' | 'hint') => {
        try {
            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                const imageType = item.types.find(type => type.startsWith('image/'));
                if (imageType) {
                    const blob = await item.getType(imageType);
                    const file = new File([blob], "pasted-image.png", { type: imageType });
                    await processUpload(file, 'image', field);
                    return;
                }
            }
            alert("No image found in clipboard");
        } catch (err) {
            console.error(err);
            alert("Could not read from clipboard. Try using Ctrl+V on the area below.");
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div className="bg-dark-900 border border-dark-800 rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-6 max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center border-b border-dark-800 pb-4">
                    <h3 className="text-xl font-bold text-white">
                        {initialCard ? t('card.edit') : t('card.new')}
                    </h3>
                    <button onClick={onCancel} className="text-dark-400 hover:text-white transition-colors">
                        <FontAwesomeIcon icon={faTimes} className="text-xl" />
                    </button>
                </div>

                <div className="space-y-4">
                    {/* Target Sentence */}
                    <div>
                        <label className="block text-xs font-bold uppercase text-dark-400 mb-2 tracking-wider">{t('card.target')}</label>
                        <textarea
                            className="w-full p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 focus:ring-1 focus:ring-primary-500 outline-none transition-all font-bold text-lg resize-none custom-scrollbar"
                            value={targetSentence}
                            onChange={e => setTargetSentence(e.target.value)}
                            placeholder={t('card.targetPlaceholder')}
                            autoFocus
                            rows={3}
                        />
                    </div>

                    {/* Accepted Variants */}
                    <div>
                        <label className="block text-xs font-bold uppercase text-dark-400 mb-2 tracking-wider">{t('card.variants')}</label>
                        <input
                            className="w-full p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all text-sm"
                            value={variants}
                            onChange={e => setVariants(e.target.value)}
                            placeholder={t('card.variantsPlaceholder')}
                        />
                    </div>

                    {/* Text Hint */}
                    <div>
                        <label className="block text-xs font-bold uppercase text-dark-400 mb-2 tracking-wider">{t('card.hint')}</label>
                        <textarea
                            className="w-full p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all text-sm resize-none custom-scrollbar"
                            value={promptHintText}
                            onChange={e => setPromptHintText(e.target.value)}
                            placeholder={t('card.hintPlaceholder')}
                            rows={2}
                        />
                    </div>

                    {/* Assets Section */}
                    <div className="grid grid-cols-2 gap-4">
                        {/* Main Image */}
                        <div
                            className="bg-dark-950 border border-dashed border-dark-700 rounded-xl p-4 flex flex-col items-center justify-center text-center relative aspect-square group hover:border-primary-500/50 transition-colors focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500/50"
                            tabIndex={0}
                            onPaste={(e) => handlePaste(e, 'prompt')}
                        >
                            {promptImageSrc ? (
                                <>
                                    <img src={promptImageSrc} alt="Prompt" className="obj-cover w-full h-full rounded-lg" />
                                    <button onClick={() => { setPromptImageId(undefined); setPromptImageSrc(null); }} className="absolute top-2 right-2 bg-red-500 text-white p-1 rounded-full text-xs w-6 h-6 shadow-lg hover:scale-110 transition-transform">
                                        <FontAwesomeIcon icon={faTimes} />
                                    </button>
                                </>
                            ) : (
                                <div className="flex flex-col items-center justify-center w-full h-full gap-3">
                                    <label className="cursor-pointer flex flex-col items-center justify-center group-hover:text-primary-400 transition-colors">
                                        <FontAwesomeIcon icon={faImage} className="text-2xl mb-2 text-dark-600 group-hover:text-primary-500 transition-colors" />
                                        <span className="text-xs text-dark-400 font-medium">{t('card.addImage')}</span>
                                        <input type="file" accept="image/*" className="hidden" onChange={e => handleUpload(e, 'image', 'prompt')} />
                                    </label>

                                    <div className="flex items-center gap-2 w-full px-4">
                                        <div className="h-px bg-dark-800 flex-1"></div>
                                        <span className="text-[10px] text-dark-600 font-bold uppercase">{t('card.or')}</span>
                                        <div className="h-px bg-dark-800 flex-1"></div>
                                    </div>

                                    <button
                                        onClick={() => handlePasteClick('prompt')}
                                        className="text-xs flex items-center gap-2 bg-dark-800 hover:bg-dark-700 text-dark-300 hover:text-white px-3 py-1.5 rounded-lg transition-colors border border-dark-700"
                                    >
                                        <FontAwesomeIcon icon={faPaste} />
                                        {t('card.paste')}
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Hint Image */}
                        <div
                            className="bg-dark-950 border border-dashed border-dark-700 rounded-xl p-4 flex flex-col items-center justify-center text-center relative aspect-square group hover:border-primary-500/50 transition-colors focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500/50"
                            tabIndex={0}
                            onPaste={(e) => handlePaste(e, 'hint')}
                        >
                            {promptHintImageSrc ? (
                                <>
                                    <img src={promptHintImageSrc} alt="Hint" className="obj-cover w-full h-full rounded-lg opacity-80" />
                                    <button onClick={() => { setPromptHintImageId(undefined); setPromptHintImageSrc(null); }} className="absolute top-2 right-2 bg-red-500 text-white p-1 rounded-full text-xs w-6 h-6 shadow-lg hover:scale-110 transition-transform">
                                        <FontAwesomeIcon icon={faTimes} />
                                    </button>
                                </>
                            ) : (
                                <div className="flex flex-col items-center justify-center w-full h-full gap-3">
                                    <label className="cursor-pointer flex flex-col items-center justify-center group-hover:text-primary-400 transition-colors">
                                        <FontAwesomeIcon icon={faImage} className="text-2xl mb-2 text-dark-600 group-hover:text-primary-500 transition-colors" />
                                        <span className="text-xs text-dark-400 font-medium">{t('card.addHintImage')}</span>
                                        <input type="file" accept="image/*" className="hidden" onChange={e => handleUpload(e, 'image', 'hint')} />
                                    </label>

                                    <div className="flex items-center gap-2 w-full px-4">
                                        <div className="h-px bg-dark-800 flex-1"></div>
                                        <span className="text-[10px] text-dark-600 font-bold uppercase">{t('card.or')}</span>
                                        <div className="h-px bg-dark-800 flex-1"></div>
                                    </div>

                                    <button
                                        onClick={() => handlePasteClick('hint')}
                                        className="text-xs flex items-center gap-2 bg-dark-800 hover:bg-dark-700 text-dark-300 hover:text-white px-3 py-1.5 rounded-lg transition-colors border border-dark-700"
                                    >
                                        <FontAwesomeIcon icon={faPaste} />
                                        {t('card.paste')}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Audio Override */}
                    <div className="bg-dark-950 border border-dashed border-dark-700 rounded-xl p-3 flex items-center justify-between group hover:border-primary-500/50 transition-colors">
                        {audioSrc ? (
                            <div className="flex items-center gap-2 w-full">
                                <audio src={audioSrc} controls className="h-8 w-full opacity-80 hover:opacity-100 transition-opacity" />
                                <button onClick={() => { setAudioOverrideId(undefined); setAudioSrc(null); }} className="text-red-500 p-2 hover:bg-red-500/10 rounded-lg transition-colors">
                                    <FontAwesomeIcon icon={faTimes} />
                                </button>
                            </div>
                        ) : (
                            <label className="cursor-pointer flex items-center justify-center w-full gap-2 py-2">
                                <FontAwesomeIcon icon={faMusic} className="text-dark-600 group-hover:text-primary-500 transition-colors" />
                                <span className="text-xs text-dark-400 font-medium">{t('card.addAudio')}</span>
                                <input type="file" accept="audio/*" className="hidden" onChange={e => handleUpload(e, 'audio', 'audio')} />
                            </label>
                        )}
                    </div>

                    {uploading && <div className="text-center text-xs text-primary-400 font-bold animate-pulse"><FontAwesomeIcon icon={faSpinner} spin className="mr-2" /> {t('card.uploading')}</div>}
                </div>

                <div className="flex gap-4 pt-4 border-t border-dark-800">
                    <button onClick={onCancel} className="flex-1 py-3 bg-dark-800 hover:bg-dark-700 text-white rounded-xl font-bold transition-colors">{t('card.cancel')}</button>
                    <button onClick={handleSave} disabled={!targetSentence} className="flex-1 py-3 bg-primary-600 hover:bg-primary-500 text-white rounded-xl font-bold disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-primary-900/40 transition-all active:scale-95 flex items-center justify-center gap-2">
                        <FontAwesomeIcon icon={faSave} />
                        {t('card.save')}
                    </button>
                </div>
            </div>
        </div>
    );
};
