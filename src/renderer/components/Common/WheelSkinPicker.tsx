import React, { useRef, useState } from 'react';
import {
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import { useWheelSkin } from '../../hooks/useWheelSkin';
import {
  BUILT_IN_SKINS,
  BuiltInSkin,
  MAX_CUSTOM_BYTES,
  chooseBuiltInSkin,
  removeCustomSkin,
  saveCustomSkin,
} from '../../utils/wheelSkins';

/** A picture is scaled to fit this, so a phone photo is not kept at full size. */
const CUSTOM_SIZE = 256;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const shrink = (dataUrl: string): Promise<string> =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = CUSTOM_SIZE;
      canvas.height = CUSTOM_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      // Fit, not crop: a wheel photographed wider than tall keeps its shape.
      const scale = Math.min(
        CUSTOM_SIZE / image.width,
        CUSTOM_SIZE / image.height,
      );
      const width = image.width * scale;
      const height = image.height * scale;
      ctx.drawImage(
        image,
        (CUSTOM_SIZE - width) / 2,
        (CUSTOM_SIZE - height) / 2,
        width,
        height,
      );
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = () => resolve('');
    image.src = dataUrl;
  });

/**
 * Choose the steering wheel drawn on the HUD and in the telemetry screen: one
 * of the built-in styles, or a picture of your own wheel.
 */
export const WheelSkinPicker: React.FC = () => {
  const { skin, customImage } = useWheelSkin();
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/') || file.size > MAX_FILE_BYTES) {
      setMessage('Choose an image under 8 MB.');
      return;
    }
    try {
      const picture = await shrink(await readAsDataUrl(file));
      const kept = picture ? saveCustomSkin(picture) : false;
      setMessage(
        kept
          ? ''
          : `That picture could not be kept (limit ${Math.round(MAX_CUSTOM_BYTES / 1024)} KB after shrinking).`,
      );
    } catch {
      setMessage('That picture could not be read.');
    }
  };

  return (
    <Stack spacing={0.5}>
      <Stack direction="row" spacing={1} alignItems="center">
        <FormControl size="small" sx={{ minWidth: 190 }}>
          <InputLabel id="wheel-skin-label">Wheel</InputLabel>
          <Select
            labelId="wheel-skin-label"
            label="Wheel"
            value={skin}
            onChange={(event) => {
              const next = event.target.value;
              if (next === 'custom') {
                if (customImage) {
                  saveCustomSkin(customImage);
                }
              } else {
                chooseBuiltInSkin(next as BuiltInSkin);
              }
            }}
          >
            {BUILT_IN_SKINS.map((option) => (
              <MenuItem key={option.id} value={option.id}>
                {option.label}
              </MenuItem>
            ))}
            {customImage ? (
              <MenuItem value="custom">My picture</MenuItem>
            ) : null}
          </Select>
        </FormControl>
        <Button size="small" onClick={() => input.current?.click()}>
          Use my own…
        </Button>
        {customImage ? (
          <Button size="small" color="inherit" onClick={removeCustomSkin}>
            Remove
          </Button>
        ) : null}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          aria-label="Upload wheel picture"
          data-testid="wheel-upload"
          onChange={(event) => {
            upload(event.target.files?.[0]);
            // So choosing the same file again still fires.
            // eslint-disable-next-line no-param-reassign
            event.target.value = '';
          }}
        />
      </Stack>
      {message ? (
        <Typography variant="caption" color="error">
          {message}
        </Typography>
      ) : null}
    </Stack>
  );
};
