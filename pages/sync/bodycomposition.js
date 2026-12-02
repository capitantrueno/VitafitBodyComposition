import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import axios from 'axios';
import useLocalStorageState from 'use-local-storage-state'
import { useBodyCompositionContext } from '../../contexts/bodycomposition.context';
import { yagccUploadUrl } from '../../services/config';
import { appleHealthShortcutUrl } from '../../services/appleHealth';
import { intervalsSuccessMessage, intervalsErrorMessage, garminResponseMessage, garminErrorMessage } from '../../services/syncMessages';

const Spinner = () => (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
);

// Saves a File through a temporary link. The object URL is revoked later: revoking it right after
// click() can cancel the download on iOS browsers (Bluefy).
function downloadFile(file) {
    const href = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = href;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(href), 60000);
}

// iOS browsers (Bluefy included) ignore download links, but can share files: Save to Files, AirDrop...
// Desktop Chrome can share files too on some systems, where a download is still the better choice.
function shouldShareFile(file) {
    const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports itself as a Mac
    return iOS && navigator.canShare?.({ files: [file] }) === true;
}

export default function BodyComposition() {
    const { bodyComposition, setBodyComposition } = useBodyCompositionContext();
    const [weightKg, setWeightKg] = useState(bodyComposition.weightKg ?? 0);
    const [bmi, setBmi] = useState(bodyComposition.bmi ?? 0);
    const [fatPercentage, setFatPercentage] = useState(bodyComposition.fatPercentage ?? 0);
    const [skeletalMuscleKg, setSkeletalMuscleKg] = useState(bodyComposition.skeletalMuscleKg ?? 0);
    const [waterPercentage, setWaterPercentage] = useState(bodyComposition.waterPercentage ?? 0);
    const [boneKg, setBoneKg] = useState(bodyComposition.boneKg ?? 0);
    const [visceralFat, setVisceralFat] = useState(bodyComposition.visceralFat ?? 0);
    const [metabolicAge, setMetabolicAge] = useState(bodyComposition.metabolicAge ?? 0);
    const [bmr, setBmr] = useState(bodyComposition.bmr ?? 0);
    const [syncToGarmin, setSyncToGarmin] = useLocalStorageState('syncToGarmin', { defaultValue: false });
    useEffect(() => {
        let value;
        value = (localStorage.getItem("syncToGarmin") || false) === 'true'
        setSyncToGarmin(value)
    }, [setSyncToGarmin])
    const checkSyncToGarminHandler = () => {
        localStorage.setItem("syncToGarmin", !syncToGarmin)
        setSyncToGarmin(!syncToGarmin)
    }
    const [garminEmail, setGarminEmail] = useLocalStorageState('garminEmail', {
        defaultValue: ''
    });
    const [garminPassword, setGarminPassword] = useState('');
    const [showGarminMFACode, setShowGarminMFACode] = useState(false);
    const [garminMfaCode, setGarminMfaCode] = useState('');
    const [garminClientId, setGarminClientId] = useState('');
    const [garminAccessToken, setGarminAccessToken] = useLocalStorageState('garminAccessToken', {
        defaultValue: ''
    });
    const [garminTokenSecret, setGarminTokenSecret] = useLocalStorageState('garminTokenSecret', {
        defaultValue: ''
    });
    const [saveGarminToken, setSaveGarminToken] = useLocalStorageState('saveGarminToken', {
        defaultValue: false
    });

    useEffect(() => {
        let value;
        value = (localStorage.getItem("saveGarminToken") || false) === 'true'
        setSaveGarminToken(value)
    }, [setSaveGarminToken])
    const checkSaveGarminTokenHandler = () => {
        localStorage.setItem("saveGarminToken", !saveGarminToken)
        setSaveGarminToken(!saveGarminToken)
    }

    const isGarminTokenSaved = saveGarminToken && garminAccessToken && garminTokenSecret;

    const clearTokens = async () => {
        clearGarminTokens();
        clearIntervalsToken();
    }
    const clearGarminTokens = async () => {
        setGarminAccessToken('');
        setGarminTokenSecret('');
    }
    const clearIntervalsToken = async () => {
        setIntervalsApiKey('');
    }

    const [syncToIntervals, setSyncToIntervals] = useLocalStorageState('syncToIntervals', { defaultValue: false });
    useEffect(() => {
        let value;
        value = (localStorage.getItem("syncToIntervals") || false) === 'true'
        setSyncToIntervals(value)
    }, [setSyncToIntervals])
    const checkSyncToIntervalsHandler = () => {
        localStorage.setItem("syncToIntervals", !syncToIntervals)
        setSyncToIntervals(!syncToIntervals)
    }
    const [intervalsApiKey, setIntervalsApiKey] = useLocalStorageState('intervalsApiKey', {
        defaultValue: ''
    });

    const [saveIntervalsApiKey, setSaveIntervalsApiKey] = useLocalStorageState('saveIntervalsApiKey', {
        defaultValue: false
    });

    useEffect(() => {
        let value;
        value = (localStorage.getItem("saveIntervalsApiKey") || false) === 'true'
        setSaveIntervalsApiKey(value)
    }, [setSaveIntervalsApiKey])
    const checkSaveIntervalsApiKeyHandler = () => {
        localStorage.setItem("saveIntervalsApiKey", !saveIntervalsApiKey)
        setSaveIntervalsApiKey(!saveIntervalsApiKey)
    }
    const isIntervalsApiKeySaved = saveIntervalsApiKey && intervalsApiKey;

    const [syncToAppleHealth, setSyncToAppleHealth] = useLocalStorageState('syncToAppleHealth', { defaultValue: false });
    useEffect(() => {
        let value;
        value = (localStorage.getItem("syncToAppleHealth") || false) === 'true'
        setSyncToAppleHealth(value)
    }, [setSyncToAppleHealth])
    const checkSyncToAppleHealthHandler = () => {
        localStorage.setItem("syncToAppleHealth", !syncToAppleHealth)
        setSyncToAppleHealth(!syncToAppleHealth)
    }

    const anySyncTarget = syncToGarmin || syncToIntervals || syncToAppleHealth;
    // Text shown in the Sync Data button while uploading (null when idle).
    const [syncStatus, setSyncStatus] = useState(null);
    // Blocks a second submit before the disabled button is re-rendered (e.g. a quick double tap).
    const syncing = useRef(false);

    const preapareApiRequest = () => {
        const payload =
        {
            timeStamp: -1,
            weight: parseFloat(weightKg ?? 0),
            percentFat: parseFloat(fatPercentage ?? 0),
            percentHydration: parseFloat(waterPercentage ?? 0),
            boneMass: parseFloat(boneKg ?? 0),
            muscleMass: parseFloat(skeletalMuscleKg ?? 0),
            visceralFatRating: parseFloat(visceralFat ?? 0),
            metabolicAge: parseFloat(metabolicAge ?? 0),
            bodyMassIndex: parseFloat(bmi ?? 0),
        }

        return payload;
    }

    // Text shown in the .fit link while the file is generated (null when idle), and the last generated file.
    const [fitStatus, setFitStatus] = useState(null);
    const [fitFile, setFitFile] = useState(null);

    const shareFitFile = async (file) => {
        try {
            await navigator.share({ files: [file], title: file.name });
        } catch (err) {
            // AbortError: the user closed the share sheet. NotAllowedError: opened too long after the tap
            // (the file took a while to arrive); the "Save or share" button is shown for a new tap.
            if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') alert(`.fit file: sharing failed (${err.message}).`);
        }
    };

    const generateFitFile = async (event) => {
        event.preventDefault();
        if (fitStatus !== null) return;
        setFitStatus('Generating .fit file...');
        setFitFile(null);
        const payload = { ...preapareApiRequest(), createOnlyFile: true };
        try {
            let axiosConfig = {
                headers: {
                    'accept': 'application/json',
                    'Content-Type': 'application/json',
                },
                responseType: 'blob'
            };

            await axios
                .post(yagccUploadUrl(), payload, axiosConfig)
                .then(response => {
                    const file = new File([response.data], `garmin_weight_${(new Date().toJSON().slice(0, 10))}.fit`,
                        { type: 'application/octet-stream' });
                    setFitFile(file);
                    if (shouldShareFile(file)) shareFitFile(file);
                    else downloadFile(file);
                })
                .catch(async error => {
                    console.log(error);
                    // responseType is 'blob', so the error body is a Blob too
                    const detail = await error?.response?.data?.text?.();
                    alert(`.fit file failed: ${detail || error.message}`);
                });

        }
        catch (err) {
            console.log(err);
            alert(`Error: ${err.message}`);
        }
        finally {
            setFitStatus(null);
        }
    }

    const submitForm = async (event) => {
        event.preventDefault();
        if (syncing.current) return;
        syncing.current = true;
        setSyncStatus('Syncing...');

        const payload = preapareApiRequest();
        try {
            let axiosConfig = {
                headers: {
                    'accept': 'application/json',
                    'Content-Type': 'application/json',
                }
            };

            if (syncToIntervals) {
                setSyncStatus('Uploading to Intervals...');
                const base64Encoded = btoa(`API_KEY:${intervalsApiKey}`);
                const intervalsAxiosConfig = {
                    headers: {
                        ...axiosConfig.headers,
                        'Authorization': `Basic ${base64Encoded}`
                    }
                };
                const today = new Date().toISOString().split('T')[0];
                const intervalsPayload = {
                    id: today,
                    weight: payload.weight,
                    BMI: payload.bodyMassIndex,
                    bodyFat: payload.percentFat,
                    BoneMass: payload.boneMass,
                    MuscleMass: payload.muscleMass,
                    VisceralFat: payload.visceralFatRating,
                    Water: payload.percentHydration,
                    BMR: parseFloat(bmr ?? 0),
                };

                await axios
                    .put('https://intervals.icu/api/v1/athlete/0/wellness', intervalsPayload, intervalsAxiosConfig)
                    .then(() => {
                        // axios only resolves for 2xx answers
                        alert(intervalsSuccessMessage());
                    })
                    .catch(error => {
                        console.log(error);
                        const { message, clearApiKey } = intervalsErrorMessage(error);
                        if (clearApiKey) {
                            clearIntervalsToken();
                        }
                        alert(message);
                    });

            }

            if (syncToGarmin) {
                setSyncStatus('Uploading to Garmin...');

                // Field names expected by YAGCC's BodyCompositionRequest (case-insensitive).
                const garminPayload = {
                    ...payload,
                    email: garminEmail,
                    password: garminPassword,
                    mfaCode: garminMfaCode,
                    clientId: garminClientId,
                    accessToken: garminAccessToken,
                    tokenSecret: garminTokenSecret,
                };

                await axios
                    .post(yagccUploadUrl(), garminPayload, axiosConfig)
                    .then(response => {
                        console.log(response);
                        // a TypeError here would end in the .catch below and be shown as "proxy did not answer"
                        const uploadResult = response.data?.uploadResult;
                        if (saveGarminToken && uploadResult?.accessToken && uploadResult?.tokenSecret) {
                            setGarminAccessToken(uploadResult.accessToken);
                            setGarminTokenSecret(uploadResult.tokenSecret);
                        }
                        const { message, mfaRequested } = garminResponseMessage(response);
                        setShowGarminMFACode(mfaRequested);
                        if (mfaRequested) {
                            setGarminClientId(response.data.clientId);
                        }
                        alert(message);
                    })
                    .catch(error => {
                        console.log(error);
                        const { message, clearTokens } = garminErrorMessage(error);
                        if (clearTokens) {
                            clearGarminTokens();
                        }
                        alert(message);
                    });
            }

            // last, because opening the shortcut leaves the browser
            if (syncToAppleHealth) {
                setSyncStatus('Opening Apple Health...');
                window.location.href = appleHealthShortcutUrl({
                    weightKg: payload.weight,
                    bmi: payload.bodyMassIndex,
                    fatPercentage: payload.percentFat,
                });
            }

        }
        catch (err) {
            console.log(err);
            alert(`Error: ${err.message}`);
        }
        finally {
            syncing.current = false;
            setSyncStatus(null);
        }
    };

    return (
        <>
            <div className='flex flex-wrap'>
                <div className='w-full max-w-sm ml-auto mr-auto'>
                    <h1 className='text-2xl font-bold text-center mb-5'>Sync Body Composition Form</h1>
                    <form onSubmit={submitForm}
                        className=''>
                        <div className=' flex justify-between gap-2'>
                            <label className="block">
                                <span className="text-gray-700">Weight (kg)</span>
                                <input
                                    type="number"
                                    name="weightKg"
                                    step="0.01"
                                    min={0}
                                    value={weightKg}
                                    onChange={(e) => setWeightKg(e.target.value)}
                                    className="
                                mt-1
                                block
                                w-full
                                rounded-md
                                border-gray-300
                                shadow-sm
                                focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                              "
                                    placeholder=""
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700">BMI</span>
                                <input
                                    type="number"
                                    name="bmi"
                                    step="0.01"
                                    min={0}
                                    value={bmi}
                                    onChange={(e) => setBmi(e.target.value)}
                                    className="
                                mt-1
                                block
                                w-full
                                rounded-md
                                border-gray-300
                                shadow-sm
                                focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                              "
                                    placeholder=""
                                />
                            </label>
                        </div>
                        <div className='flex justify-between gap-2'>
                            <label className="block">
                                <span className="text-gray-700">Body Fat (%)</span>
                                <input
                                    type="number"
                                    name="fatPercentage"
                                    step="0.01"
                                    min={0}
                                    value={fatPercentage}
                                    onChange={(e) => setFatPercentage(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700">Skeletal Muscle Mass (kg)</span>
                                <input
                                    type="number"
                                    name="skeletalMuscleKg"
                                    step="0.01"
                                    min={0}
                                    value={skeletalMuscleKg}
                                    onChange={(e) => setSkeletalMuscleKg(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label></div>
                        <div className='flex justify-between gap-2'>
                            <label className="block">
                                <span className="text-gray-700">Body Water (%)</span>
                                <input
                                    type="number"
                                    name="waterPercentage"
                                    step="0.01"
                                    min={0}
                                    value={waterPercentage}
                                    onChange={(e) => setWaterPercentage(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700">Bone Mass (kg)</span>
                                <input
                                    type="number"
                                    name="boneKg"
                                    step="0.01"
                                    min={0}
                                    value={boneKg}
                                    onChange={(e) => setBoneKg(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label></div>
                        <div className='flex justify-between gap-2'>
                            <label className="block">
                                <span className="text-gray-700">Visceral Fat</span>
                                <input
                                    type="number"
                                    name="visceralFat"
                                    step="0.01"
                                    min={0}
                                    value={visceralFat}
                                    onChange={(e) => setVisceralFat(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700">Metabolic Age (years)</span>
                                <input
                                    type="number"
                                    name="metabolicAge"
                                    step="0.01"
                                    min={0}
                                    value={metabolicAge}
                                    onChange={(e) => setMetabolicAge(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label>
                        </div>
                        <div className='flex justify-between gap-2'>
                            <label className="block">
                                <span className="text-gray-700">BMR (kcal)</span>
                                <input
                                    type="number"
                                    name="bmr"
                                    step="1"
                                    min={0}
                                    value={bmr}
                                    onChange={(e) => setBmr(e.target.value)}
                                    className="
                        mt-1
                        block
                        w-full
                        rounded-md
                        border-gray-300
                        shadow-sm
                        focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                      "
                                    placeholder=""
                                />
                            </label>
                        </div>

                        <div className="flex flex-wrap justify-between gap-2">
                            <div className="mt-2">
                                <input type="checkbox" id="syncToGarmin" checked={syncToGarmin} onChange={checkSyncToGarminHandler} />
                                <label htmlFor="syncToGarmin" className="ml-2">Garmin</label>
                            </div>

                            <div className="mt-2">
                                <input type="checkbox" id="syncToIntervals" checked={syncToIntervals} onChange={checkSyncToIntervalsHandler} />
                                <label htmlFor="syncToIntervals" className="ml-2">Intervals</label>
                            </div>

                            <div className="mt-2">
                                <input type="checkbox" id="syncToAppleHealth" checked={syncToAppleHealth} onChange={checkSyncToAppleHealthHandler} />
                                <label htmlFor="syncToAppleHealth" className="ml-2">Apple Health</label>
                            </div>
                        </div>

                        {syncToAppleHealth && <p className="mt-2 text-sm text-gray-700">
                            Opens the &quot;Vitafit to Health&quot; iOS Shortcut, which logs weight, BMI, body fat and lean body mass.
                        </p>}

                        {syncToIntervals && !isIntervalsApiKeySaved && <label className="block mt-10">
                            <span className="text-gray-700">API Key</span>
                            <input
                                type="text"
                                name="apiKey"
                                value={intervalsApiKey}
                                onChange={(e) => setIntervalsApiKey(e.target.value)}
                                required
                                className="
                                    mt-1
                                    block
                                    w-full
                                    rounded-md
                                    border-gray-300
                                    shadow-sm
                                    focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                                "
                                placeholder="Your API Key"
                            />
                        </label>}
                        {syncToIntervals && !isIntervalsApiKeySaved && <div className="mt-2">
                            <input type="checkbox" id="saveIntervalsApiKey" checked={saveIntervalsApiKey} onChange={checkSaveIntervalsApiKeyHandler} />
                            <label htmlFor="saveIntervalsApiKey" className="ml-2">remember me (save access token in the browser) </label>
                        </div>
                        }

                        {syncToGarmin && !isGarminTokenSaved && <label className="block mt-10">
                            <span className="text-gray-700">Email address</span>
                            <input
                                type="email"
                                name="password"
                                value={garminEmail}
                                onChange={(e) => setGarminEmail(e.target.value)}
                                required
                                className="
                                    mt-1
                                    block
                                    w-full
                                    rounded-md
                                    border-gray-300
                                    shadow-sm
                                    focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                                "
                                placeholder="john@example.com"
                            />
                        </label>}
                        {syncToGarmin && !isGarminTokenSaved && <label className="block">
                            <span className="text-gray-700">Password</span>
                            <input
                                type="password"
                                name='garminPassword'
                                value={garminPassword}
                                onChange={(e) => setGarminPassword(e.target.value)}
                                required
                                className="
                                    mt-1
                                    block
                                    w-full
                                    rounded-md
                                    border-gray-300
                                    shadow-sm
                                    focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50
                                    "
                                placeholder="********"
                            />
                        </label>}
                        {syncToGarmin && !isGarminTokenSaved && <div className="mt-2">
                            <input type="checkbox" id="saveGarminToken" checked={saveGarminToken} onChange={checkSaveGarminTokenHandler} />
                            <label htmlFor="saveGarminToken" className="ml-2">remember me (save access token in the browser) </label>
                        </div>
                        }

                        {(isGarminTokenSaved || isIntervalsApiKeySaved) && <div className="mt-5">
                            <label className="block text-center">
                                {isGarminTokenSaved && <div>Logged at Garmin as <i>{garminEmail}</i></div>}
                                {isIntervalsApiKeySaved && <div>Logged at Intervals as <i>{intervalsApiKey.length > 5 ? `${intervalsApiKey.substring(0, 5)}...` : intervalsApiKey}</i></div>}
                                <a href='#' className="underline" onClick={clearTokens}>
                                    Clear access tokens and change credencials
                                </a>
                            </label>
                        </div>}
                        <div className='flex flex-wrap'>
                            <Link href="/" passHref>
                                <button
                                    type="button"
                                    className='bg-red-600 hover:bg-red-800 text-white font-bold py-2 px-4 rounded mt-5 mr-auto'
                                >  &lt; Back
                                </button>
                            </Link>
                            <button
                                type="submit"
                                disabled={!anySyncTarget || syncStatus !== null}
                                title={anySyncTarget ? undefined : 'Select at least one service'}
                                className={`${!anySyncTarget ? 'bg-gray-400 cursor-not-allowed' : syncStatus !== null ? 'bg-blue-700 cursor-wait' : 'bg-blue-500 hover:bg-blue-700'} text-white font-bold py-2 px-4 rounded mt-5 ml-auto inline-flex items-center gap-2`}
                            >
                                {syncStatus !== null && <Spinner />}
                                {syncStatus ?? 'Sync Data'}
                            </button>
                            {syncToGarmin && <div className="block text-justify">
                                <a href='#' aria-disabled={fitStatus !== null}
                                    className={`underline mt-5 mb-2 flex items-center justify-center gap-2 ${fitStatus !== null ? 'cursor-wait text-gray-500' : ''}`}
                                    onClick={generateFitFile}>
                                    {fitStatus !== null && <Spinner />}
                                    {fitStatus ?? 'Generate only .fit file without Email and Password.'}
                                </a>
                                {fitFile && (shouldShareFile(fitFile)
                                    ? <div className="mb-2 text-sm text-center text-green-700">
                                        &quot;{fitFile.name}&quot; is ready.
                                        <button type="button" onClick={() => shareFitFile(fitFile)}
                                            className='block mx-auto mt-2 bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded'>
                                            Save or share .fit file
                                        </button>
                                    </div>
                                    : <div className="mb-2 text-sm text-center text-green-700">
                                        &quot;{fitFile.name}&quot; is ready. If the download did not start,{' '}
                                        <button type="button" className="underline" onClick={() => downloadFile(fitFile)}>download it again</button>.
                                    </div>)}
                                <span>It can be used to manually upload data to the <a href='https://connect.garmin.com/modern/import-data' className="underline" target='_blank' >
                                    Garmin Connect website
                                </a> in case you don&apos;t want to provide your credentials or if the API has a problem with too many requests.</span>

                            </div>}
                        </div>

                    </form>
                </div>
            </div>
        </>
    )
}